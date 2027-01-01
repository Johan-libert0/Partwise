// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Base} from "./Base.sol";
import {Zap} from "../src/Zap.sol";
import {Hub} from "../src/Hub.sol";
import {Contest} from "../src/Contest.sol";
import {TestDesk} from "../src/testnet/TestDesk.sol";

contract ExtrasTest is Base {
    function _claim(address who) internal {
        vm.startPrank(who, who);
        desk.claim();
        usd.approve(address(zap), type(uint256).max);
        usd.approve(address(desk), type(uint256).max);
        vm.stopPrank();
    }

    function testDeskClaimsAndSwaps() public {
        _claim(bob);
        assertEq(usd.balanceOf(bob), 1_000e6, "claim");
        vm.startPrank(bob, bob);
        vm.expectRevert(TestDesk.TooSoon.selector);
        desk.claim();
        uint256 n0 = nvda.balanceOf(bob);
        assertEq(desk.buy(nvda, 200e6, 1e18), 1e18, "one NVDA at $200");
        assertEq(nvda.balanceOf(bob), n0 + 1e18, "received");
        assertEq(desk.buy(btc, 100e6, 0), 0.001e8, "bitcoin decimals");
        vm.expectRevert(TestDesk.PriceMoved.selector);
        desk.buy(nvda, 200e6, 1e18 + 1);
        nvda.approve(address(desk), 1e18);
        assertEq(desk.sell(nvda, 1e18, 0), 200e6, "back to dollars");
        skip(1 days);
        desk.claim();
        vm.stopPrank();
        assertEq(usd.balanceOf(bob), 1_900e6, "balance");
    }

    function _order(uint256 id, uint256 amount, bytes memory data) internal view returns (Zap.Order memory o) {
        o.dollars = address(usd);
        o.amount = amount;
        o.exchange = address(desk);
        o.data = data;
        o.id = id;
        o.part = 1;
        o.deadline = FAR;
    }

    function testBuyAndSellWithDollars() public {
        uint256 id = _open(100e18);
        _claim(bob);
        Zap.Order memory b = _order(id, 500e6, abi.encodeCall(TestDesk.buy, (nvda, 500e6, 0)));
        Zap.Order memory s = _order(id, 0, abi.encodeCall(TestDesk.sell, (nvda, type(uint256).max, 0)));
        vm.startPrank(bob, bob);
        uint256 parts = zap.buy(b);
        assertEq(_part(id, 1).balanceOf(bob), parts, "parts go to the user");
        assertGe(hub.walletUsd(bob), 500e8, "counts toward the user's limit");
        skip(61);
        _part(id, 1).approve(address(zap), type(uint256).max);
        s.amount = parts;
        uint256 out = zap.sell(s);
        vm.stopPrank();
        assertGe(out, 495e6, "dollars back less two fees");
        assertLe(out, 495.0125e6, "dollars back less two fees");
        assertEq(nvda.balanceOf(address(zap)) + usd.balanceOf(address(zap)), 0, "nothing left behind");
        _checkBooks();
    }

    function testFastDollarSaleIsQueuedForTheUser() public {
        uint256 id = _open(100e18);
        _claim(bob);
        vm.startPrank(bob, bob);
        uint256 parts = zap.buy(_order(id, 500e6, abi.encodeCall(TestDesk.buy, (nvda, 500e6, 0))));
        _part(id, 1).approve(address(zap), type(uint256).max);
        assertEq(zap.sell(_order(id, parts, abi.encodeCall(TestDesk.sell, (nvda, type(uint256).max, 0)))), 0, "queued");
        vm.stopPrank();
        assertTrue(hub.getTicket(0).account == bob, "in the user's name");
        skip(48 hours);
        uint256 n = nvda.balanceOf(bob);
        hub.collect(0);
        assertGe(nvda.balanceOf(bob), n + 2.4e18, "paid to the user");
    }

    function testZapProtections() public {
        uint256 id = _open(100e18);
        _claim(bob);
        vm.expectRevert(Zap.NotAllowed.selector);
        zap.setExchange(address(hub), true);
        vm.expectRevert(Zap.NotAllowed.selector);
        zap.setExchange(address(nvda), true);
        Zap.Order memory o = _order(id, 500e6, abi.encodeCall(TestDesk.buy, (nvda, 500e6, 0)));
        vm.startPrank(bob, bob);
        vm.expectRevert();
        zap.setExchange(bob, true);
        o.minBacking = 3e18;
        vm.expectRevert(Zap.BadSwap.selector);
        zap.buy(o);
        o.minBacking = 0;
        o.minOut = 1e30;
        vm.expectRevert(Hub.PriceMoved.selector);
        zap.buy(o);
        o.exchange = address(0x1234);
        vm.expectRevert(Zap.NotAllowed.selector);
        zap.buy(o);
        vm.stopPrank();
    }

    function testContest() public {
        uint64 t = uint64(vm.getBlockTimestamp());
        vm.prank(bob, bob);
        vm.expectRevert();
        contest.createRound("x", t + 10, t + 10, t + 20);
        vm.expectRevert(Contest.BadInput.selector);
        contest.createRound("x", t + 10, t + 10, t + 10);
        uint256 r = contest.createRound("Round one", t + 100, t + 100, t + 200);
        vm.startPrank(bob, bob);
        contest.enter(r);
        vm.expectRevert(Contest.AlreadyEntered.selector);
        contest.enter(r);
        vm.stopPrank();
        skip(100);
        vm.prank(alice, alice);
        vm.expectRevert(Contest.EntryClosed.selector);
        contest.enter(r);
        assertEq(contest.getRound(r).entrants, 1, "entrants");
    }

    function testDividendLeavesPartsAlone() public {
        uint256 id = _open(10e18);
        uint256 held = hub.getAsset(NVDA).held;
        uint256 when = vm.getBlockTimestamp() + 1 days;
        nvda.setUIMultiplier(1.01e18, when);
        assertEq(nvda.uiMultiplier(), 1e18, "not yet");
        skip(1 days);
        assertEq(nvda.uiMultiplier(), 1.01e18, "one per cent more shares behind each token");
        assertEq(hub.getAsset(NVDA).held, held, "token counts do not change");
        vm.startPrank(bob, bob);
        hub.makeSets(id, 1e18);
        skip(61);
        hub.redeemSets(id, 1e18);
        vm.stopPrank();
        _checkBooks();
    }

    function testTestFeedsOnlyByUpdater() public {
        uint256[] memory i = new uint256[](1);
        uint256[] memory p = new uint256[](1);
        (i[0], p[0]) = (1, 250e8);
        vm.prank(bob, bob);
        vm.expectRevert();
        feeds.set(i, p);
        feeds.set(i, p);
        assertEq(hub.priceOf(NVDA), 250e8, "new price");
    }
}
