// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {FixedPointMathLib as F} from "solady/utils/FixedPointMathLib.sol";
import {SafeTransferLib as S} from "solady/utils/SafeTransferLib.sol";
import {LibClone} from "solady/utils/LibClone.sol";
import {ReentrancyGuard} from "solady/utils/ReentrancyGuard.sol";
import {Ownable} from "solady/auth/Ownable.sol";
import {PartToken} from "./PartToken.sol";
import {Pricing} from "./Pricing.sol";

interface IWETH {
    function deposit() external payable;
    function withdraw(uint256) external;
}

interface IFeed {
    function latestRoundData() external view returns (uint80, int256, uint256, uint256, uint80);
}

interface IBeacon {
    function implementation() external view returns (address);
}

interface IFeeDiscount {
    function feeFor(address account, uint256 baseFeeBps) external view returns (uint256);
}

interface IDecimals {
    function decimals() external view returns (uint8);
}

/// @title Hub
/// @notice Holds every backing token, creates markets, prices parts and pays withdrawals.
///
/// Promises enforced by this code:
/// - One full set of parts always converts back into its backing token, without a fee.
/// - The owner cannot move, freeze or reduce anyone's funds, and cannot stop withdrawals.
/// - A suspicious withdrawal is queued for at most 48 hours. It is never cancelled.
contract Hub is Ownable, ReentrancyGuard {
    // ---------------------------------------------------------------- types

    struct Asset {
        address token;
        uint8 decimals;
        bool enabled; // new deposits allowed
        address feed; // optional price feed, 8 decimals
        uint96 price; // used when there is no feed, 8 decimals
        address beacon; // optional, for tokens whose code sits behind a beacon
        bytes32 codeId; // approved code
        bytes32 seenCodeId; // last code that raised a hold
        uint256 held; // everything owed to users in this token, including fees and queued withdrawals
        uint64 holdUntil;
        uint64 nextHoldAt;
        uint64 windowStart;
        uint256 windowRef;
        uint256 windowOut;
    }

    struct Market {
        uint32 asset;
        uint32 createdAt;
        address creator;
        uint256 scale; // part units per smallest backing unit
        uint256 sets; // backing units that stand behind parts, in the pool or in wallets
        uint256 poolShares;
        uint256 feePerShare; // scaled by 1e27
        uint256[] weights;
        uint256[] reserves;
        address[] parts;
    }

    struct Position {
        uint256 shares;
        uint256 feeMark;
        uint256 feesOwed;
    }

    struct Ticket {
        address account;
        uint32 asset;
        uint64 readyAt;
        uint8 reason;
        bool paid;
        uint256 amount;
    }

    struct NewMarket {
        uint256 asset;
        uint256 partsPerToken;
        uint256[] weights;
        string[] names;
        string[] symbols;
        string title;
        string about;
        uint256 amount;
    }

    // ------------------------------------------------------------ constants

    uint256 public constant HOLD = 48 hours;
    uint256 public constant HOLD_REST = 7 days;
    uint256 public constant FAST_EXIT = 60;
    uint256 public constant WINDOW = 1 hours;
    uint256 public constant MAX_FEE_BPS = 100;
    uint256 public constant MAX_ASSETS = 24;
    uint256 internal constant LOCKED_SHARES = 1e9;
    uint256 internal constant RAY = 1e27;

    uint8 public constant REASON_WALLET = 1;
    uint8 public constant REASON_ASSET = 2;
    uint8 public constant REASON_CONTRACT = 3;
    uint8 public constant REASON_FAST = 4;
    uint8 public constant REASON_LARGE = 5;
    uint8 public constant REASON_CODE = 6;

    // -------------------------------------------------------------- storage

    address public immutable partCode;
    address public immutable weth;

    address public guardian;
    address public feeDiscount;
    bool public depositsPaused;
    uint16 public feeBps = 50;
    uint256 public walletCapUsd; // 8 decimals
    uint256 public totalCapUsd; // 8 decimals
    uint256 public minTradeUsd = 1e6; // $0.01

    Asset[] internal _assets;
    Market[] internal _markets;
    Ticket[] internal _tickets;

    mapping(address => uint256) public assetIdPlusOne;
    mapping(uint256 => mapping(address => Position)) internal _positions;
    mapping(address => mapping(uint256 => uint256)) public netDeposit; // backing units put in minus taken out
    mapping(address => mapping(uint256 => uint256)) public lastDepositAt;
    mapping(address => uint256) public walletHoldUntil;
    mapping(address => uint256) public nextWalletHoldAt;
    mapping(address => bool) public trusted; // reviewed contracts that act for a user

    // --------------------------------------------------------------- events

    event AssetListed(uint256 indexed asset, address token);
    event AssetUpdated(uint256 indexed asset, bool enabled, address feed, uint256 price);
    event MarketCreated(
        uint256 indexed id,
        uint256 indexed asset,
        address indexed creator,
        address[] parts,
        uint256[] weights,
        uint256 partsPerToken,
        string title,
        string about,
        uint256 time
    );
    event Sync(uint256 indexed id, uint256[] reserves, uint256 sets, uint256 time);
    event Trade(
        uint256 indexed id,
        address indexed account,
        uint256 indexed part,
        bool isBuy,
        uint256 backing,
        uint256 parts,
        uint256 fee,
        uint256 usdPrice,
        uint256 time
    );
    event Sets(uint256 indexed id, address indexed account, bool made, uint256 backing, uint256 parts, uint256 time);
    event Liquidity(
        uint256 indexed id,
        address indexed account,
        bool added,
        uint256 shares,
        uint256 backing,
        uint256 fees,
        uint256[] partsOut,
        uint256 time
    );
    event Paid(address indexed account, uint256 indexed asset, uint256 amount, uint256 time);
    event Queued(
        uint256 indexed ticket,
        address indexed account,
        uint256 indexed asset,
        uint256 amount,
        uint256 readyAt,
        uint8 reason,
        uint256 time
    );
    event Collected(uint256 indexed ticket, address indexed account, uint256 time);
    event AssetHeld(uint256 indexed asset, uint256 until, uint8 reason);
    event WalletHeld(address indexed account, uint256 until);
    event Settings(uint256 feeBps, uint256 walletCapUsd, uint256 totalCapUsd, uint256 minTradeUsd, bool depositsPaused);
    event RoleSet(string role, address account, bool on);

    // --------------------------------------------------------------- errors

    error BadInput();
    error NotAllowed();
    error DepositsClosed();
    error OverWalletCap();
    error OverTotalCap();
    error PriceUnavailable();
    error TooSmall();
    error PriceMoved();
    error Expired();
    error NotReady();
    error BadToken();

    constructor(address owner_, address weth_, uint256 walletCapUsd_, uint256 totalCapUsd_) {
        _initializeOwner(owner_);
        partCode = address(new PartToken());
        weth = weth_;
        walletCapUsd = walletCapUsd_;
        totalCapUsd = totalCapUsd_;
    }

    receive() external payable {
        if (msg.sender != weth) revert NotAllowed();
    }

    modifier before(uint256 deadline) {
        if (block.timestamp > deadline) revert Expired();
        _;
    }

    // -------------------------------------------------------------- markets

    function createMarket(NewMarket calldata m) external payable nonReentrant returns (uint256 id) {
        uint256 n = m.weights.length;
        if (n < 2 || n > 16 || m.names.length != n || m.symbols.length != n) revert BadInput();
        if (m.partsPerToken == 0 || m.partsPerToken > 1_000_000) revert BadInput();
        _checkText(m.title, 48, false);
        _checkText(m.about, 280, true);
        if (_usd(m.asset, m.amount) < 1e8) revert TooSmall(); // at least $1 to open
        _pullIn(m.asset, m.amount);

        id = _markets.length;
        Market storage k = _markets.push();
        k.asset = uint32(m.asset);
        k.createdAt = uint32(block.timestamp);
        k.creator = msg.sender;
        k.scale = m.partsPerToken * 10 ** (18 - _assets[m.asset].decimals);
        k.sets = m.amount;

        uint256 start = m.amount * k.scale;
        uint256 sum;
        for (uint256 i; i < n; ++i) {
            if (m.weights[i] < 1e15) revert BadInput(); // 0.1% minimum
            sum += m.weights[i];
            _checkText(m.names[i], 32, false);
            _checkText(m.symbols[i], 12, false);
            address part = LibClone.clone(partCode);
            PartToken(part).initialize(id, m.names[i], m.symbols[i]);
            k.weights.push(m.weights[i]);
            k.reserves.push(start);
            k.parts.push(part);
        }
        if (sum != 1e18) revert BadInput();

        k.poolShares = start;
        // A tiny amount is locked for ever so the pool can never be emptied.
        _positions[id][msg.sender].shares = start - LOCKED_SHARES;

        emit MarketCreated(id, m.asset, msg.sender, k.parts, k.weights, m.partsPerToken, m.title, m.about, block.timestamp);
        emit Liquidity(id, msg.sender, true, start - LOCKED_SHARES, m.amount, 0, new uint256[](n), block.timestamp);
        emit Sync(id, k.reserves, k.sets, block.timestamp);
    }

    // ---------------------------------------------------------------- trade

    /// @param account Receives the parts. Must be the caller unless the caller is a reviewed contract.
    function buy(uint256 id, uint256 part, uint256 amountIn, uint256 minParts, address account, uint256 deadline)
        external
        payable
        nonReentrant
        before(deadline)
        returns (uint256 out)
    {
        _requireActor(account);
        Market storage k = _market(id, part);
        if (_usd(k.asset, amountIn) < minTradeUsd) revert TooSmall();
        _pullInFor(k.asset, amountIn, account);
        uint256 fee;
        (out, fee) = _buy(k, part, amountIn, account);
        if (out < minParts) revert PriceMoved();
        PartToken(k.parts[part]).mint(account, out);
        emit Trade(id, account, part, true, amountIn, out, fee, priceOf(k.asset), block.timestamp);
        emit Sync(id, k.reserves, k.sets, block.timestamp);
    }

    /// @return received Backing paid now, after the fee. Zero if the withdrawal was queued.
    function sell(uint256 id, uint256 part, uint256 partsIn, uint256 minBacking, address account, uint256 deadline)
        external
        nonReentrant
        before(deadline)
        returns (uint256 received)
    {
        _requireActor(account);
        Market storage k = _market(id, part);
        PartToken(k.parts[part]).burn(msg.sender, partsIn);
        uint256 gross = _sell(k, part, partsIn);
        uint256 fee = _takeFee(k, gross, account);
        received = gross - fee;
        if (received < minBacking) revert PriceMoved();
        emit Trade(id, account, part, false, received, partsIn, fee, _priceOrZero(k.asset), block.timestamp);
        emit Sync(id, k.reserves, k.sets, block.timestamp);
        if (!_payOut(k.asset, account, msg.sender, received)) received = 0;
    }

    /// @notice Exchange one part for another in the same market, paying the fee once.
    function switchPart(uint256 id, uint256 from, uint256 to, uint256 partsIn, uint256 minParts, uint256 deadline)
        external
        nonReentrant
        before(deadline)
        returns (uint256 out)
    {
        Market storage k = _market(id, from);
        if (to >= k.parts.length || to == from) revert BadInput();
        PartToken(k.parts[from]).burn(msg.sender, partsIn);
        uint256 gross = _sell(k, from, partsIn);
        uint256 usdPrice = _priceOrZero(k.asset);
        emit Trade(id, msg.sender, from, false, gross, partsIn, 0, usdPrice, block.timestamp);
        uint256 fee;
        (out, fee) = _buy(k, to, gross, msg.sender);
        if (out < minParts) revert PriceMoved();
        PartToken(k.parts[to]).mint(msg.sender, out);
        emit Trade(id, msg.sender, to, true, gross, out, fee, usdPrice, block.timestamp);
        emit Sync(id, k.reserves, k.sets, block.timestamp);
    }

    // ------------------------------------------------------------ full sets

    /// @notice Deposit backing and receive every part. No fee.
    function makeSets(uint256 id, uint256 amount) external payable nonReentrant {
        Market storage k = _market(id, 0);
        if (amount == 0) revert TooSmall();
        _pullIn(k.asset, amount);
        k.sets += amount;
        uint256 parts = amount * k.scale;
        for (uint256 i; i < k.parts.length; ++i) {
            PartToken(k.parts[i]).mint(msg.sender, parts);
        }
        emit Sets(id, msg.sender, true, amount, parts, block.timestamp);
    }

    /// @notice Return every part and withdraw the backing. No fee, no price, always available.
    function redeemSets(uint256 id, uint256 amount) external nonReentrant returns (bool paidNow) {
        Market storage k = _market(id, 0);
        if (amount == 0) revert TooSmall();
        uint256 parts = amount * k.scale;
        for (uint256 i; i < k.parts.length; ++i) {
            PartToken(k.parts[i]).burn(msg.sender, parts);
        }
        k.sets -= amount;
        emit Sets(id, msg.sender, false, amount, parts, block.timestamp);
        paidNow = _payOut(k.asset, msg.sender, msg.sender, amount);
    }

    // ------------------------------------------------------------ liquidity

    /// @notice Fund a market at its current prices. Parts the pool does not need are sent to the caller.
    function addLiquidity(uint256 id, uint256 amount, uint256 minShares, uint256 deadline)
        external
        payable
        nonReentrant
        before(deadline)
        returns (uint256 shares)
    {
        Market storage k = _market(id, 0);
        _pullIn(k.asset, amount);
        uint256 n = k.parts.length;
        uint256 s = amount * k.scale;
        uint256 largest;
        for (uint256 i; i < n; ++i) {
            largest = F.max(largest, k.reserves[i]);
        }
        shares = F.fullMulDiv(k.poolShares, s, largest);
        if (shares == 0) revert TooSmall();
        if (shares < minShares) revert PriceMoved();

        Position storage p = _settle(k, id, msg.sender);
        uint256[] memory extra = new uint256[](n);
        for (uint256 i; i < n; ++i) {
            uint256 need = F.min(s, F.fullMulDivUp(k.reserves[i], s, largest));
            k.reserves[i] += need;
            extra[i] = s - need;
            if (extra[i] != 0) PartToken(k.parts[i]).mint(msg.sender, extra[i]);
        }
        k.sets += amount;
        k.poolShares += shares;
        p.shares += shares;
        emit Liquidity(id, msg.sender, true, shares, amount, 0, extra, block.timestamp);
        emit Sync(id, k.reserves, k.sets, block.timestamp);
    }

    /// @notice Withdraw a share of the pool with its fees. Full sets are paid in backing, the rest in parts.
    function removeLiquidity(uint256 id, uint256 shares, uint256 minBacking, uint256 deadline)
        external
        nonReentrant
        before(deadline)
        returns (uint256 backing, bool paidNow)
    {
        Market storage k = _market(id, 0);
        Position storage p = _settle(k, id, msg.sender);
        if (shares == 0 || shares > p.shares) revert BadInput();
        uint256 n = k.parts.length;
        uint256[] memory outs = new uint256[](n);
        uint256 smallest = type(uint256).max;
        for (uint256 i; i < n; ++i) {
            outs[i] = F.fullMulDiv(k.reserves[i], shares, k.poolShares);
            smallest = F.min(smallest, outs[i]);
        }
        backing = smallest / k.scale;
        uint256 joined = backing * k.scale;
        for (uint256 i; i < n; ++i) {
            k.reserves[i] -= outs[i];
            outs[i] -= joined;
            if (outs[i] != 0) PartToken(k.parts[i]).mint(msg.sender, outs[i]);
        }
        if (backing < minBacking) revert PriceMoved();
        k.sets -= backing;
        k.poolShares -= shares;
        p.shares -= shares;
        uint256 fees = p.feesOwed;
        p.feesOwed = 0;
        emit Liquidity(id, msg.sender, false, shares, backing, fees, outs, block.timestamp);
        emit Sync(id, k.reserves, k.sets, block.timestamp);
        paidNow = _payOut(k.asset, msg.sender, msg.sender, backing + fees);
    }

    /// @notice Collect trading fees without touching the funded amount.
    function claimFees(uint256 id) external nonReentrant returns (uint256 fees, bool paidNow) {
        Market storage k = _market(id, 0);
        Position storage p = _settle(k, id, msg.sender);
        fees = p.feesOwed;
        if (fees == 0) revert TooSmall();
        p.feesOwed = 0;
        emit Liquidity(id, msg.sender, false, 0, 0, fees, new uint256[](k.parts.length), block.timestamp);
        paidNow = _payOut(k.asset, msg.sender, msg.sender, fees);
    }

    // ---------------------------------------------------- queued withdrawals

    /// @notice Pay a queued withdrawal once its time is up. Anyone may call it; only its owner is paid.
    function collect(uint256 ticket) external nonReentrant {
        Ticket storage t = _tickets[ticket];
        if (t.paid) revert BadInput();
        if (block.timestamp < t.readyAt) revert NotReady();
        t.paid = true;
        emit Collected(ticket, t.account, block.timestamp);
        _send(t.asset, t.account, t.amount);
    }

    /// @notice Anyone can ask the Hub to compare a token's code with the approved version.
    function checkCode(uint256 asset) external returns (bool same) {
        return _codeIsApproved(asset);
    }

    // ------------------------------------------------------------- guardian

    /// @notice The guardian can only start a 48-hour hold. It cannot extend, repeat within 7 days, or move funds.
    function holdWallet(address account) external {
        if (msg.sender != guardian || block.timestamp < nextWalletHoldAt[account]) revert NotAllowed();
        uint256 until = block.timestamp + HOLD;
        walletHoldUntil[account] = until;
        nextWalletHoldAt[account] = until + HOLD_REST;
        emit WalletHeld(account, until);
    }

    function holdAsset(uint256 asset) external {
        if (msg.sender != guardian || !_startAssetHold(_assets[asset], asset, REASON_ASSET)) revert NotAllowed();
    }

    // ---------------------------------------------------------------- owner

    function listAsset(address token, address feed, uint96 price, address beacon) external onlyOwner returns (uint256 id) {
        id = _assets.length;
        uint8 d = IDecimals(token).decimals();
        if (assetIdPlusOne[token] != 0 || id == MAX_ASSETS || d > 18) revert BadInput();
        Asset storage a = _assets.push();
        a.token = token;
        a.decimals = d;
        a.enabled = true;
        a.feed = feed;
        a.price = price;
        a.beacon = beacon;
        a.codeId = codeIdOf(token, beacon);
        assetIdPlusOne[token] = id + 1;
        priceOf(id); // must work before anyone can deposit
        emit AssetListed(id, token);
        emit AssetUpdated(id, true, feed, price);
    }

    /// @notice Prices here are used only for the limits and minimums. They never set a trade price.
    function updateAsset(uint256 id, bool enabled, address feed, uint96 price) external onlyOwner {
        Asset storage a = _assets[id];
        a.enabled = enabled;
        a.feed = feed;
        a.price = price;
        emit AssetUpdated(id, enabled, feed, price);
    }

    /// @notice Accept a token's new code after reviewing it, so deposits can continue.
    function approveCode(uint256 id, bytes32 expected) external onlyOwner {
        Asset storage a = _assets[id];
        if (codeIdOf(a.token, a.beacon) != expected) revert BadInput();
        a.codeId = expected;
    }

    function setLimits(uint256 walletUsd, uint256 totalUsd, uint256 minUsd) external onlyOwner {
        if (minUsd > 1e8) revert BadInput(); // minimum trade can never exceed $1
        (walletCapUsd, totalCapUsd, minTradeUsd) = (walletUsd, totalUsd, minUsd);
        _emitSettings();
    }

    function setFee(uint16 bps) external onlyOwner {
        if (bps > MAX_FEE_BPS) revert BadInput();
        feeBps = bps;
        _emitSettings();
    }

    /// @notice Stops new money coming in. Selling, redeeming and withdrawing always stay open.
    function setDepositsPaused(bool on) external onlyOwner {
        depositsPaused = on;
        _emitSettings();
    }

    function setGuardian(address account) external onlyOwner {
        guardian = account;
        emit RoleSet("guardian", account, account != address(0));
    }

    function setTrusted(address account, bool on) external onlyOwner {
        trusted[account] = on;
        emit RoleSet("trusted", account, on);
    }

    /// @notice Optional and empty in V1. A discount contract can only lower a fee.
    function setFeeDiscount(address account) external onlyOwner {
        feeDiscount = account;
        emit RoleSet("feeDiscount", account, account != address(0));
    }

    // ---------------------------------------------------------------- views

    function assetCount() external view returns (uint256) {
        return _assets.length;
    }

    function marketCount() external view returns (uint256) {
        return _markets.length;
    }

    function ticketCount() external view returns (uint256) {
        return _tickets.length;
    }

    function getAsset(uint256 id) external view returns (Asset memory) {
        return _assets[id];
    }

    function getMarket(uint256 id) external view returns (Market memory) {
        return _markets[id];
    }

    function getTicket(uint256 id) external view returns (Ticket memory) {
        return _tickets[id];
    }

    /// @return p Price of each part as a share of one full set, 1e18 = the whole set.
    function partShares(uint256 id) external view returns (uint256[] memory p) {
        return Pricing.shares(_markets[id].reserves, _markets[id].weights);
    }

    function getPosition(uint256 id, address account) external view returns (uint256 shares, uint256 fees) {
        Position storage p = _positions[id][account];
        shares = p.shares;
        fees = p.feesOwed + F.fullMulDiv(p.shares, _markets[id].feePerShare - p.feeMark, RAY);
    }

    function quoteBuy(uint256 id, uint256 part, uint256 amountIn, address account)
        external
        view
        returns (uint256 out, uint256 fee)
    {
        Market storage k = _market(id, part);
        fee = F.mulDivUp(amountIn, feeFor(account), 10_000);
        out = Pricing.buyOut(k.reserves, k.weights, part, (amountIn - fee) * k.scale);
    }

    function quoteSell(uint256 id, uint256 part, uint256 partsIn, address account)
        external
        view
        returns (uint256 received, uint256 fee)
    {
        Market storage k = _market(id, part);
        uint256 gross = Pricing.sellOut(k.reserves, k.weights, part, partsIn) / k.scale;
        fee = F.mulDivUp(gross, feeFor(account), 10_000);
        received = gross - fee;
    }

    /// @notice Price in US dollars with 8 decimals, for limits only.
    function priceOf(uint256 asset) public view returns (uint256 p) {
        p = _priceOrZero(asset);
        if (p == 0) revert PriceUnavailable();
    }

    function walletUsd(address account) public view returns (uint256 total) {
        for (uint256 i; i < _assets.length; ++i) {
            uint256 net = netDeposit[account][i];
            if (net != 0) total += _usd(i, net);
        }
    }

    function totalUsd() public view returns (uint256 total) {
        for (uint256 i; i < _assets.length; ++i) {
            uint256 held = _assets[i].held;
            if (held != 0) total += _usd(i, held);
        }
    }

    function feeFor(address account) public view returns (uint256 bps) {
        bps = feeBps;
        address d = feeDiscount;
        if (d.code.length != 0) {
            (bool ok, bytes memory data) =
                d.staticcall{gas: 50_000}(abi.encodeCall(IFeeDiscount.feeFor, (account, bps)));
            if (ok && data.length == 32) bps = F.min(bps, abi.decode(data, (uint256)));
        }
    }

    function codeIdOf(address token, address beacon) public view returns (bytes32) {
        if (beacon == address(0)) return token.codehash;
        // Read defensively: a broken beacon must never be able to block a withdrawal.
        address impl = address(uint160(_read(beacon, abi.encodeCall(IBeacon.implementation, ()), 0)));
        return keccak256(abi.encode(token.codehash, impl, impl.codehash));
    }

    // ------------------------------------------------------------- internal

    function _market(uint256 id, uint256 part) internal view returns (Market storage k) {
        k = _markets[id];
        if (part >= k.parts.length) revert BadInput();
    }

    function _requireActor(address account) internal view {
        if (account != msg.sender && !trusted[msg.sender]) revert NotAllowed();
    }

    function _buy(Market storage k, uint256 part, uint256 amountIn, address account)
        internal
        returns (uint256 out, uint256 fee)
    {
        fee = _feeOn(amountIn, account);
        uint256 net = amountIn - fee;
        uint256 s = net * k.scale;
        uint256[] memory r = k.reserves;
        uint256[] memory w = k.weights;
        int256 score = Pricing.score(r, w);
        out = Pricing.buyOut(r, w, part, s);
        if (out == 0) revert TooSmall();
        for (uint256 i; i < r.length; ++i) {
            r[i] += s;
        }
        r[part] -= out;
        Pricing.requireScore(score, r, w);
        k.reserves = r;
        k.sets += net;
        k.feePerShare += F.fullMulDiv(fee, RAY, k.poolShares);
    }

    function _sell(Market storage k, uint256 part, uint256 partsIn) internal returns (uint256 gross) {
        uint256[] memory r = k.reserves;
        uint256[] memory w = k.weights;
        int256 score = Pricing.score(r, w);
        gross = Pricing.sellOut(r, w, part, partsIn) / k.scale;
        if (gross == 0) revert TooSmall();
        uint256 s = gross * k.scale;
        r[part] += partsIn;
        for (uint256 i; i < r.length; ++i) {
            r[i] -= s;
        }
        Pricing.requireScore(score, r, w);
        k.reserves = r;
        k.sets -= gross;
    }

    function _feeOn(uint256 amount, address account) internal view returns (uint256) {
        return F.mulDivUp(amount, feeFor(account), 10_000);
    }

    function _takeFee(Market storage k, uint256 amount, address account) internal returns (uint256 fee) {
        fee = _feeOn(amount, account);
        k.feePerShare += F.fullMulDiv(fee, RAY, k.poolShares);
    }

    function _settle(Market storage k, uint256 id, address account) internal returns (Position storage p) {
        p = _positions[id][account];
        p.feesOwed += F.fullMulDiv(p.shares, k.feePerShare - p.feeMark, RAY);
        p.feeMark = k.feePerShare;
    }

    // ---- money in

    function _pullIn(uint256 asset, uint256 amount) internal {
        _pullInFor(asset, amount, msg.sender);
    }

    function _pullInFor(uint256 asset, uint256 amount, address account) internal {
        Asset storage a = _assets[asset];
        if (depositsPaused || !a.enabled || block.timestamp < a.holdUntil || !_codeMatches(a)) revert DepositsClosed();
        if (msg.value != 0) {
            if (a.token != weth || msg.value != amount) revert BadInput();
            IWETH(weth).deposit{value: amount}();
        } else {
            uint256 had = S.balanceOf(a.token, address(this));
            S.safeTransferFrom(a.token, msg.sender, address(this), amount);
            if (S.balanceOf(a.token, address(this)) != had + amount) revert BadToken();
        }
        a.held += amount;
        netDeposit[account][asset] += amount;
        lastDepositAt[account][asset] = block.timestamp;
        if (walletUsd(account) > walletCapUsd) revert OverWalletCap();
        if (totalUsd() > totalCapUsd) revert OverTotalCap();
    }

    // ---- money out

    /// @dev Pays now, or queues the full amount for at most 48 hours. Never rejects.
    function _payOut(uint256 asset, address account, address payTo, uint256 amount) internal returns (bool paidNow) {
        if (amount == 0) return true;
        uint256 net = netDeposit[account][asset];
        netDeposit[account][asset] = net > amount ? net - amount : 0;

        (uint8 reason, uint256 until) = _screen(asset, account, amount);
        if (reason == 0) {
            _send(asset, payTo, amount);
            emit Paid(account, asset, amount, block.timestamp);
            return true;
        }
        uint256 ticket = _tickets.length;
        _tickets.push(Ticket(account, uint32(asset), uint64(until), reason, false, amount));
        emit Queued(ticket, account, asset, amount, until, reason, block.timestamp);
    }

    function _screen(uint256 asset, address account, uint256 amount) internal returns (uint8 reason, uint256 until) {
        Asset storage a = _assets[asset];
        if (block.timestamp < walletHoldUntil[account]) return (REASON_WALLET, walletHoldUntil[account]);
        if (!_codeIsApproved(asset) && block.timestamp < a.holdUntil) return (REASON_CODE, a.holdUntil);
        if (block.timestamp < a.holdUntil) return (REASON_ASSET, a.holdUntil);
        if (_isUnknownContract(account)) return (REASON_CONTRACT, block.timestamp + HOLD);
        if (block.timestamp < lastDepositAt[account][asset] + FAST_EXIT) return (REASON_FAST, block.timestamp + HOLD);

        if (block.timestamp >= a.windowStart + WINDOW) {
            a.windowStart = uint64(block.timestamp);
            a.windowRef = a.held;
            a.windowOut = 0;
        }
        if (a.windowOut + amount > a.windowRef / 2 && _usdOrMax(asset, amount) > totalCapUsd / 20) {
            if (_startAssetHold(a, asset, REASON_LARGE)) return (REASON_LARGE, a.holdUntil);
        }
        a.windowOut += amount;
    }

    /// @dev Contracts that nobody has reviewed. Ordinary wallets with delegated code (EIP-7702) are not affected.
    function _isUnknownContract(address account) internal view returns (bool) {
        uint256 size = account.code.length;
        if (size == 0) return account == msg.sender && msg.sender != tx.origin; // still inside a constructor
        if (size == 23) {
            bytes3 prefix;
            assembly {
                extcodecopy(account, 0x00, 0x00, 0x20)
                prefix := mload(0x00)
            }
            if (prefix == 0xef0100) return false;
        }
        return !trusted[account];
    }

    function _codeMatches(Asset storage a) internal view returns (bool) {
        return codeIdOf(a.token, a.beacon) == a.codeId;
    }

    /// @dev Raises one hold for each new version of a token's code.
    function _codeIsApproved(uint256 asset) internal returns (bool) {
        Asset storage a = _assets[asset];
        bytes32 now_ = codeIdOf(a.token, a.beacon);
        if (now_ == a.codeId) return true;
        if (now_ != a.seenCodeId) {
            a.seenCodeId = now_;
            _startAssetHold(a, asset, REASON_CODE);
        }
        return false;
    }

    function _startAssetHold(Asset storage a, uint256 asset, uint8 reason) internal returns (bool) {
        if (block.timestamp < a.nextHoldAt) return false;
        a.holdUntil = uint64(block.timestamp + HOLD);
        a.nextHoldAt = uint64(block.timestamp + HOLD + HOLD_REST);
        emit AssetHeld(asset, a.holdUntil, reason);
        return true;
    }

    function _send(uint256 asset, address to, uint256 amount) internal {
        Asset storage a = _assets[asset];
        a.held -= amount;
        if (a.token == weth && !trusted[to]) {
            IWETH(weth).withdraw(amount);
            S.forceSafeTransferETH(to, amount);
        } else {
            S.safeTransfer(a.token, to, amount);
        }
    }

    // ---- helpers

    function _priceOrZero(uint256 asset) internal view returns (uint256) {
        Asset storage a = _assets[asset];
        if (a.feed == address(0)) return a.price;
        bytes memory q = abi.encodeCall(IFeed.latestRoundData, ());
        uint256 p = _read(a.feed, q, 1);
        // Stock feeds rest over weekends and holidays, so allow five days. Read defensively: selling never needs a price.
        if (p > type(uint96).max || _read(a.feed, q, 3) < block.timestamp - 5 days) return 0;
        return p;
    }

    /// @dev Returns word number `index` of a view call's answer, or 0 if the call fails or is too short.
    function _read(address target, bytes memory call_, uint256 index) internal view returns (uint256 word) {
        assembly {
            let ok := staticcall(200000, target, add(call_, 0x20), mload(call_), 0x00, 0x00)
            if and(ok, iszero(lt(returndatasize(), add(mul(index, 0x20), 0x20)))) {
                returndatacopy(0x00, mul(index, 0x20), 0x20)
                word := mload(0x00)
            }
        }
    }

    function _usd(uint256 asset, uint256 amount) internal view returns (uint256) {
        return F.fullMulDivUp(amount, priceOf(asset), 10 ** _assets[asset].decimals);
    }

    function _usdOrMax(uint256 asset, uint256 amount) internal view returns (uint256) {
        return _priceOrZero(asset) == 0 ? type(uint256).max : _usd(asset, amount);
    }

    function _checkText(string calldata t, uint256 max, bool emptyOk) internal pure {
        uint256 len = bytes(t).length;
        if (len > max || (len == 0 && !emptyOk)) revert BadInput();
    }

    function _emitSettings() internal {
        emit Settings(feeBps, walletCapUsd, totalCapUsd, minTradeUsd, depositsPaused);
    }
}
