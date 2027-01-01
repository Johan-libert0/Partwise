// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Test} from "./Vm.sol";
import {Hub, IFeed} from "../src/Hub.sol";
import {PartToken} from "../src/PartToken.sol";

interface IERC20Like {
    function transfer(address, uint256) external returns (bool);
    function balanceOf(address) external view returns (uint256);
    function approve(address, uint256) external returns (bool);
}

/// Runs against private copies of the live networks. No real transaction is sent.
/// Set FORK=main or FORK=test to enable.
contract ForkTest is Test {
    Hub hub;
    uint256 constant FAR = type(uint256).max;

    function _story(address token, address feed, uint96 price, address beacon, address who, uint256 seed, bool eth)
        internal
    {
        uint256 a = hub.listAsset(token, feed, price, beacon);
        Hub.NewMarket memory m;
        m.asset = a;
        m.partsPerToken = 100;
        m.weights = new uint256[](2);
        (m.weights[0], m.weights[1]) = (0.5e18, 0.5e18);
        m.names = new string[](2);
        m.symbols = new string[](2);
        (m.names[0], m.names[1], m.symbols[0], m.symbols[1]) = ("One", "Two", "ONE", "TWO");
        m.title = "Fork";
        m.amount = seed;
        vm.startPrank(who, who);
        if (!eth) IERC20Like(token).approve(address(hub), type(uint256).max);
        uint256 id = hub.createMarket{value: eth ? seed : 0}(m);
        uint256 out = hub.buy{value: eth ? seed / 10 : 0}(id, 0, seed / 10, 0, who, FAR);
        hub.makeSets{value: eth ? seed / 10 : 0}(id, seed / 10);
        vm.warp(vm.getBlockTimestamp() + 61);
        uint256 had = eth ? who.balance : IERC20Like(token).balanceOf(who);
        uint256 got = hub.sell(id, 0, out, 0, who, FAR);
        assertTrue(hub.redeemSets(id, seed / 10), "paid now");
        uint256 has = eth ? who.balance : IERC20Like(token).balanceOf(who);
        assertEq(has, had + got + seed / 10, "received");
        assertEq(PartToken(hub.getMarket(id).parts[0]).balanceOf(who), 0, "all sold");
        assertGe(IERC20Like(token).balanceOf(address(hub)), hub.getAsset(a).held, "backed");
        vm.stopPrank();
    }

    function testRealTokens() public {
        if (keccak256(bytes(vm.envOr("FORK", ""))) != keccak256("main")) return vm.skip(true);
        vm.createSelectFork("https://rpc.mainnet.chain.robinhood.com");
        address weth = 0x0Bd7D308f8E1639FAb988df18A8011f41EAcAD73;
        hub = new Hub(address(this), weth, 1_000_000e8, 1_000_000e8);
        address nvda = 0xd0601CE157Db5bdC3162BbaC2a2C8aF5320D9EEC;
        address beacon = address(
            uint160(uint256(vm.load(nvda, 0xa3f0ad74e5423aebfd80d3ef4346578335a9a72aeaee59ff6cb3582b35133d50)))
        );
        assertTrue(beacon != address(0), "real tokens use a beacon");
        address user = address(0xBEEF01);
        vm.prank(0x8366a39CC670B4001A1121B8F6A443A643e40951, address(1)); // a large holder
        IERC20Like(nvda).transfer(user, 1e18);
        _story(nvda, 0x321A36e441DfBadA01Aa6f9884F14a344E133D1F, 0, beacon, user, 0.05e18, false);
        vm.deal(user, 1 ether);
        _story(weth, 0x78F3556b67E17Df817D51Ef5a990cDaF09E8d3A9, 0, address(0), user, 0.01 ether, true);
    }

    /// Every token that Version 2.0 lists, with its real price feed and the real limits: $10 per wallet, $200 in total.
    function testVersion2Tokens() public {
        if (keccak256(bytes(vm.envOr("FORK", ""))) != keccak256("main")) return vm.skip(true);
        vm.createSelectFork("https://rpc.mainnet.chain.robinhood.com");
        hub = new Hub(address(this), 0x0Bd7D308f8E1639FAb988df18A8011f41EAcAD73, 10e8, 200e8);
        address[2][8] memory t = [
            [0xCEC185eB182c47d1bA1EFc84e6959e18cd620Be4, 0xa2c5184bF03d373Dc9dE4876eb4Bce595B460251],
            [0x322F0929c4625eD5bAd873c95208D54E1c003b2d, 0x4A1166a659A55625345e9515b32adECea5547C38],
            [0x4a0E65A3EcceC6dBe60AE065F2e7bb85Fae35eEa, 0xB265810950ba6c5C0Ff821c9963014a56fD8Bffb],
            [0xd0601CE157Db5bdC3162BbaC2a2C8aF5320D9EEC, 0x379EC4f7C378F34a1B47E4F3cbeBCbAC3E8E9F15],
            [0x2e0847E8910a9732eB3fb1bb4b70a580ADAD4FE3, 0xF6f373a037c30F0e5010d854385cA89185AE638b],
            [0x12f190a9F9d7D37a250758b26824B97CE941bF54, 0xD5a1508ceD74c084eBf3cBe853e2C968fB2a651C],
            [0x894E1EC2D74FFE5AEF8Dc8A9e84686acCB964F2A, 0x820ABedFF239034956B7A9d2F0a331f9F075eB4c],
            [0x86923f96303D656E4aa86D9d42D1e57ad2023fdC, 0x943A29E7ae51A4798823ca9eEd2ed533B2A22C72]
        ];
        for (uint256 i; i < 8; ++i) {
            (address token, address feed) = (t[i][0], t[i][1]);
            address beacon = address(
                uint160(uint256(vm.load(token, 0xa3f0ad74e5423aebfd80d3ef4346578335a9a72aeaee59ff6cb3582b35133d50)))
            );
            assertTrue((beacon == address(0)) == (i == 0), "stocks use a beacon");
            address user = address(uint160(0xBEEF10 + i));
            (bool ok, bytes memory d) = token.staticcall(abi.encodeWithSignature("decimals()"));
            assertTrue(ok, "decimals");
            (, int256 price,,,) = IFeed(feed).latestRoundData();
            uint256 six = 6e8 * 10 ** abi.decode(d, (uint8)) / uint256(price); // $6 of it
            vm.prank(0x8366a39CC670B4001A1121B8F6A443A643e40951, address(1)); // a large holder
            IERC20Like(token).transfer(user, six * 3);
            _story(token, feed, 0, beacon, user, six, false);
            // $6 to open is still in the market. Another $6 would pass the $10 limit.
            uint256 last = hub.marketCount() - 1;
            vm.startPrank(user, user);
            vm.expectRevert(Hub.OverWalletCap.selector);
            hub.makeSets(last, six);
            vm.stopPrank();
        }
        assertLe(hub.totalUsd(), 200e8, "total limit");
    }

    function testOfficialTestTokens() public {
        if (keccak256(bytes(vm.envOr("FORK", ""))) != keccak256("test")) return vm.skip(true);
        vm.createSelectFork("https://rpc.testnet.chain.robinhood.com");
        hub = new Hub(address(this), address(1), 1_000_000e8, 1_000_000e8);
        address beacon = 0x1dF3cA0fD30ED5eeb09eB01938f4E9c5196E6Ca5;
        address who = 0xF060e6f9beb38d71af9e5FE6812091088CBD030E;
        address[5] memory t = [
            0xC9f9c86933092BbbfFF3CCb4b105A4A94bf3Bd4E,
            0x5884aD2f920c162CFBbACc88C9C51AA75eC09E02,
            0x1FBE1a0e43594b3455993B5dE5Fd0A7A266298d0,
            0x3b8262A63d25f0477c4DDE23F83cfe22Cb768C93,
            0x71178BAc73cBeb415514eB542a8995b82669778d
        ];
        for (uint256 i; i < 5; ++i) _story(t[i], address(0), 400e8, beacon, who, 1e18, false);
    }
}
