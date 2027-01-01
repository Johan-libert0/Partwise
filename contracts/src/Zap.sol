// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {SafeTransferLib as S} from "solady/utils/SafeTransferLib.sol";
import {ReentrancyGuard} from "solady/utils/ReentrancyGuard.sol";
import {Ownable} from "solady/auth/Ownable.sol";
import {Hub} from "./Hub.sol";

/// @title Zap
/// @notice Buys or sells a part using dollars in one transaction. It swaps dollars for the backing token at an
/// approved exchange, then trades at the Hub. V1 uses the test desk; V2.0 can approve a real exchange router.
/// It never keeps a balance between transactions.
contract Zap is ReentrancyGuard, Ownable {
    Hub public immutable hub;
    mapping(address => bool) public exchangeAllowed;

    event ExchangeSet(address exchange, bool on);

    error NotAllowed();
    error BadSwap();

    constructor(address owner_, Hub hub_) {
        _initializeOwner(owner_);
        hub = hub_;
    }

    function setExchange(address exchange, bool on) external onlyOwner {
        // An exchange must never be one of our own contracts or a listed token.
        if (exchange == address(hub) || exchange == address(this) || hub.assetIdPlusOne(exchange) != 0) revert NotAllowed();
        exchangeAllowed[exchange] = on;
        emit ExchangeSet(exchange, on);
    }

    struct Order {
        address dollars;
        uint256 amount; // dollars in for a buy, parts in for a sell
        address exchange;
        bytes data;
        uint256 id;
        uint256 part;
        uint256 minBacking;
        uint256 minOut; // parts for a buy, dollars for a sell
        uint256 deadline;
    }

    function buy(Order calldata o) external nonReentrant returns (uint256 parts) {
        address backing = _backing(o.id);
        S.safeTransferFrom(o.dollars, msg.sender, address(this), o.amount);
        uint256 got = _swap(o.exchange, o.data, o.dollars, backing, o.amount);
        if (got < o.minBacking) revert BadSwap();
        S.safeApproveWithRetry(backing, address(hub), got);
        parts = hub.buy(o.id, o.part, got, o.minOut, msg.sender, o.deadline);
        _refund(o.dollars);
    }

    /// @return dollarsOut Zero if the Hub queued the withdrawal; the backing token then waits under the caller's name.
    function sell(Order calldata o) external nonReentrant returns (uint256 dollarsOut) {
        address backing = _backing(o.id);
        address part = hub.getMarket(o.id).parts[o.part];
        S.safeTransferFrom(part, msg.sender, address(this), o.amount);
        uint256 received = hub.sell(o.id, o.part, o.amount, o.minBacking, msg.sender, o.deadline);
        if (received == 0) return 0;
        dollarsOut = _swap(o.exchange, o.data, backing, o.dollars, received);
        if (dollarsOut < o.minOut) revert BadSwap();
        S.safeTransfer(o.dollars, msg.sender, dollarsOut);
        _refund(backing);
    }

    function _backing(uint256 id) internal view returns (address) {
        return hub.getAsset(hub.getMarket(id).asset).token;
    }

    function _swap(address exchange, bytes calldata data, address from, address to, uint256 amount)
        internal
        returns (uint256 got)
    {
        if (!exchangeAllowed[exchange]) revert NotAllowed();
        uint256 had = S.balanceOf(to, address(this));
        S.safeApproveWithRetry(from, exchange, amount);
        (bool ok,) = exchange.call(data);
        if (!ok) revert BadSwap();
        S.safeApproveWithRetry(from, exchange, 0);
        got = S.balanceOf(to, address(this)) - had;
    }

    function _refund(address token) internal {
        uint256 left = S.balanceOf(token, address(this));
        if (left != 0) S.safeTransfer(token, msg.sender, left);
    }
}
