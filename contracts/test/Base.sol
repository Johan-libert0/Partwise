// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Test} from "./Vm.sol";
import {Hub} from "../src/Hub.sol";
import {Zap} from "../src/Zap.sol";
import {Contest} from "../src/Contest.sol";
import {PartToken} from "../src/PartToken.sol";
import {TestToken} from "../src/testnet/TestToken.sol";
import {TestDesk} from "../src/testnet/TestDesk.sol";
import {TestFeeds} from "../src/testnet/TestFeed.sol";
import {TestWETH} from "../src/testnet/TestWETH.sol";

contract Base is Test {
    Hub hub;
    Zap zap;
    Contest contest;
    TestWETH weth;
    TestToken nvda;
    TestToken btc;
    TestToken usd;
    TestDesk desk;
    TestFeeds feeds;

    address alice = address(0xA11CE);
    address bob = address(0xB0B);
    address guard = address(0x6A5D);

    uint256 constant ETH = 0;
    uint256 constant NVDA = 1;
    uint256 constant BTC = 2;
    uint256 constant FAR = type(uint256).max;

    function setUp() public virtual {
        vm.warp(1_800_000_000);
        weth = new TestWETH();
        hub = new Hub(address(this), address(weth), 1_000_000e8, 10_000_000e8);
        feeds = new TestFeeds(address(this));
        nvda = new TestToken(address(this), "Test NVIDIA", "tNVDA", 18);
        btc = new TestToken(address(this), "Test Bitcoin", "tBTC", 8);
        usd = new TestToken(address(this), "Test Dollars", "tUSD", 6);
        hub.listAsset(address(weth), address(feeds.add(2000e8)), 0, address(0));
        hub.listAsset(address(nvda), address(feeds.add(200e8)), 0, address(0));
        hub.listAsset(address(btc), address(0), 100_000e8, address(0));
        hub.setGuardian(guard);
        zap = new Zap(address(this), hub);
        hub.setTrusted(address(zap), true);
        desk = new TestDesk(hub, usd);
        nvda.setMinter(address(desk), true);
        btc.setMinter(address(desk), true);
        usd.setMinter(address(desk), true);
        nvda.setMinter(address(this), true);
        btc.setMinter(address(this), true);
        zap.setExchange(address(desk), true);
        contest = new Contest(address(this));
        _fund(alice);
        _fund(bob);
    }

    function _fund(address who) internal {
        vm.deal(who, 1_000 ether);
        nvda.mint(who, 10_000e18);
        btc.mint(who, 100e8);
        vm.startPrank(who, who);
        nvda.approve(address(hub), type(uint256).max);
        btc.approve(address(hub), type(uint256).max);
        vm.stopPrank();
    }

    function _spec(uint256 asset, uint256 perToken, uint256[] memory w, uint256 amount)
        internal
        pure
        returns (Hub.NewMarket memory m)
    {
        m.asset = asset;
        m.partsPerToken = perToken;
        m.weights = w;
        m.names = new string[](w.length);
        m.symbols = new string[](w.length);
        for (uint256 i; i < w.length; ++i) {
            m.names[i] = string(abi.encodePacked("Part ", bytes1(uint8(65 + i))));
            m.symbols[i] = string(abi.encodePacked("P", bytes1(uint8(65 + i))));
        }
        m.title = "A market";
        m.amount = amount;
    }

    function _w3() internal pure returns (uint256[] memory w) {
        w = new uint256[](3);
        (w[0], w[1], w[2]) = (0.58e18, 0.295e18, 0.125e18);
    }

    function _open(uint256 amount) internal returns (uint256 id) {
        vm.prank(alice, alice);
        id = hub.createMarket(_spec(NVDA, 100, _w3(), amount));
        skip(61);
    }

    function _part(uint256 id, uint256 k) internal view returns (PartToken) {
        return PartToken(hub.getMarket(id).parts[k]);
    }

    /// Everything the Hub owes must be there, and every part must be backed.
    function _checkBooks() internal view {
        _checkAsset(ETH, weth.balanceOf(address(hub)));
        _checkAsset(NVDA, nvda.balanceOf(address(hub)));
        _checkAsset(BTC, btc.balanceOf(address(hub)));
    }

    function _checkAsset(uint256 asset, uint256 balance) internal view {
        uint256 held = hub.getAsset(asset).held;
        assertGe(balance, held, "token balance below what is owed");
        uint256 owed;
        for (uint256 i; i < hub.ticketCount(); ++i) {
            Hub.Ticket memory t = hub.getTicket(i);
            if (t.asset == asset && !t.paid) owed += t.amount;
        }
        for (uint256 id; id < hub.marketCount(); ++id) {
            Hub.Market memory m = hub.getMarket(id);
            if (m.asset != asset) continue;
            owed += m.sets;
            for (uint256 k; k < m.parts.length; ++k) {
                assertEq(m.reserves[k] + PartToken(m.parts[k]).totalSupply(), m.sets * m.scale, "part not backed");
            }
            (, uint256 fa) = hub.getPosition(id, alice);
            (, uint256 fb) = hub.getPosition(id, bob);
            owed += fa + fb;
        }
        assertGe(held, owed, "held below the sum of claims");
    }
}
