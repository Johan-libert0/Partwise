// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Base} from "./Base.sol";
import {Hub} from "../src/Hub.sol";
import {PartToken} from "../src/PartToken.sol";

contract HubTest is Base {
    // ------------------------------------------------------------- basics

    function testOpenMarket() public {
        uint256 id = _open(10e18);
        Hub.Market memory m = hub.getMarket(id);
        assertEq(m.parts.length, 3, "parts");
        uint256[] memory p = hub.partShares(id);
        assertGe(p[0] + 2, 0.58e18, "opening price is the weight");
        assertLe(p[0], 0.58e18, "opening price is the weight");
        assertEq(keccak256(bytes(PartToken(m.parts[1]).symbol())) == keccak256("PB") ? 1 : 0, 1, "symbol");
        _checkBooks();
    }

    function testOpenMarketRejectsBadInput() public {
        uint256[] memory w = _w3();
        w[0] += 1;
        _failOpen(_spec(NVDA, 100, w, 1e18)); // weights over 100%
        w = _w3();
        (w[0], w[1], w[2]) = (0.9995e18, 0.0004e18, 0.0001e18);
        _failOpen(_spec(NVDA, 100, w, 1e18)); // a weight under 0.1%
        _failOpen(_spec(NVDA, 0, _w3(), 1e18));
        _failOpen(_spec(NVDA, 1_000_001, _w3(), 1e18));
        _failOpen(_spec(NVDA, 100, new uint256[](17), 1e18));
        _failOpen(_spec(NVDA, 100, _w3(), 0.004e18)); // under $1
        _failOpen(_spec(9, 100, _w3(), 1e18)); // unknown token
        Hub.NewMarket memory m = _spec(NVDA, 100, _w3(), 1e18);
        m.names[1] = "";
        _failOpen(m);
        m = _spec(NVDA, 100, _w3(), 1e18);
        m.title = "123456789012345678901234567890123456789012345678X";
        _failOpen(m);
    }

    function _failOpen(Hub.NewMarket memory m) internal {
        vm.prank(alice, alice);
        vm.expectRevert();
        hub.createMarket(m);
    }

    function testFullSetIsAlwaysWorthOneToken() public {
        uint256 id = _open(10e18);
        uint256 start = nvda.balanceOf(bob);
        vm.startPrank(bob, bob);
        hub.makeSets(id, 3e18);
        assertEq(_part(id, 2).balanceOf(bob), 300e18, "parts");
        skip(61);
        hub.redeemSets(id, 3e18);
        vm.stopPrank();
        assertEq(nvda.balanceOf(bob), start, "exact return");
        _checkBooks();
    }

    function testEthMarketPaysEth() public {
        uint256 start = alice.balance;
        vm.prank(alice, alice);
        uint256 id = hub.createMarket{value: 1 ether}(_spec(ETH, 1000, _w3(), 1 ether));
        vm.startPrank(bob, bob);
        uint256 out = hub.buy{value: 0.1 ether}(id, 1, 0.1 ether, 0, bob, FAR);
        skip(61);
        uint256 before_ = bob.balance;
        uint256 got = hub.sell(id, 1, out, 0, bob, FAR);
        vm.stopPrank();
        assertEq(bob.balance, before_ + got, "paid in ETH");
        assertLe(got, 0.099002500000000000 ether, "fee twice");
        assertGe(got + 1e6, 0.099002500000000000 ether, "fee twice");
        assertEq(alice.balance, start - 1 ether, "seed");
        _checkBooks();
    }

    function testEthAmountMustMatch() public {
        vm.startPrank(alice, alice);
        vm.expectRevert(Hub.BadInput.selector);
        hub.createMarket{value: 0.5 ether}(_spec(ETH, 1000, _w3(), 1 ether));
        vm.expectRevert(Hub.BadInput.selector);
        hub.createMarket{value: 1 ether}(_spec(NVDA, 1000, _w3(), 1 ether));
        vm.stopPrank();
    }

    function testEightDecimalToken() public {
        vm.prank(alice, alice);
        uint256 id = hub.createMarket(_spec(BTC, 1000, _w3(), 1e8));
        vm.startPrank(bob, bob);
        uint256 out = hub.buy(id, 0, 0.01e8, 0, bob, FAR);
        skip(61);
        hub.sell(id, 0, out, 0, bob, FAR);
        hub.makeSets(id, 123_456);
        skip(61);
        hub.redeemSets(id, 123_456);
        vm.stopPrank();
        _checkBooks();
    }

    function testLimitsOnOrders() public {
        uint256 id = _open(10e18);
        vm.startPrank(bob, bob);
        (uint256 q,) = hub.quoteBuy(id, 0, 1e18, bob);
        vm.expectRevert(Hub.PriceMoved.selector);
        hub.buy(id, 0, 1e18, q + 1, bob, FAR);
        vm.expectRevert(Hub.Expired.selector);
        hub.buy(id, 0, 1e18, 0, bob, vm.getBlockTimestamp() - 1);
        vm.expectRevert(Hub.TooSmall.selector);
        hub.buy(id, 0, 1e13, 0, bob, FAR);
        vm.expectRevert(Hub.NotAllowed.selector);
        hub.buy(id, 0, 1e18, 0, alice, FAR);
        assertEq(hub.buy(id, 0, 1e18, q, bob, FAR), q, "quote is exact");
        skip(61);
        (uint256 s,) = hub.quoteSell(id, 0, q, bob);
        vm.expectRevert(Hub.PriceMoved.selector);
        hub.sell(id, 0, q, s + 1, bob, FAR);
        assertEq(hub.sell(id, 0, q, s, bob, FAR), s, "sell quote is exact");
        vm.expectRevert();
        hub.sell(id, 0, 1e18, 0, bob, FAR); // nothing left to sell
        vm.stopPrank();
    }

    function testSwitchPartChargesOneFee() public {
        uint256 id = _open(100e18);
        vm.startPrank(bob, bob);
        uint256 a = hub.buy(id, 0, 1e18, 0, bob, FAR);
        uint256 b = hub.switchPart(id, 0, 2, a, 0, FAR);
        vm.expectRevert(Hub.BadInput.selector);
        hub.switchPart(id, 2, 2, b, 0, FAR);
        skip(61);
        uint256 got = hub.sell(id, 2, b, 0, bob, FAR);
        vm.stopPrank();
        assertGe(got, 0.985e18, "three fees in all");
        assertLe(got, 0.98508e18, "three fees in all");
        _checkBooks();
    }

    // ---------------------------------------------------------- liquidity

    function testFeesGoToFundersOnly() public {
        uint256 id = _open(10e18);
        vm.prank(bob, bob);
        hub.addLiquidity(id, 30e18, 0, FAR);
        vm.prank(alice, alice);
        hub.buy(id, 1, 1e18, 0, alice, FAR);
        (, uint256 fa) = hub.getPosition(id, alice);
        (, uint256 fb) = hub.getPosition(id, bob);
        // The shortfall is the share locked for ever when the market opened.
        assertGe(fa + 2000, 0.005e18 / 4, "a quarter");
        assertGe(fb + 2000, 0.005e18 * 3 / 4, "three quarters");
        assertLe(fa + fb, 0.005e18, "no more than the fee");
        skip(61);
        uint256 b0 = nvda.balanceOf(bob);
        vm.prank(bob, bob);
        (uint256 fees, bool now_) = hub.claimFees(id);
        assertTrue(now_, "paid");
        assertEq(nvda.balanceOf(bob), b0 + fees, "received");
        _checkBooks();
    }

    function testLateFunderGetsNoOldFees() public {
        uint256 id = _open(10e18);
        vm.prank(alice, alice);
        hub.buy(id, 1, 1e18, 0, alice, FAR);
        vm.prank(bob, bob);
        hub.addLiquidity(id, 10e18, 0, FAR);
        (, uint256 fb) = hub.getPosition(id, bob);
        assertEq(fb, 0, "old fees");
    }

    function testLiquidityKeepsPrices() public {
        uint256 id = _open(10e18);
        vm.prank(alice, alice);
        hub.buy(id, 0, 5e18, 0, alice, FAR);
        uint256[] memory p = hub.partShares(id);
        vm.prank(bob, bob);
        uint256 sh = hub.addLiquidity(id, 7e18, 0, FAR);
        uint256[] memory q = hub.partShares(id);
        for (uint256 i; i < 3; ++i) assertLe(p[i] > q[i] ? p[i] - q[i] : q[i] - p[i], 1e3, "price moved");
        skip(61);
        vm.prank(bob, bob);
        (uint256 back,) = hub.removeLiquidity(id, sh, 0, FAR);
        // Bob now holds every part again; joining what is left returns his money.
        uint256 least = type(uint256).max;
        for (uint256 i; i < 3; ++i) {
            uint256 have = _part(id, i).balanceOf(bob);
            if (have < least) least = have;
        }
        vm.prank(bob, bob);
        hub.redeemSets(id, least / 100);
        assertGe(back + least / 100 + 10, 7e18, "money back");
        assertLe(back + least / 100, 7e18, "not more");
        _checkBooks();
    }

    function testEveryoneCanLeaveAndPoolStillWorks() public {
        uint256 id = _open(10e18);
        (uint256 sh,) = hub.getPosition(id, alice);
        vm.startPrank(alice, alice);
        vm.expectRevert(Hub.BadInput.selector);
        hub.removeLiquidity(id, sh + 1, 0, FAR);
        hub.removeLiquidity(id, sh, 0, FAR);
        hub.addLiquidity(id, 5e18, 0, FAR);
        hub.buy(id, 0, 1e18, 0, alice, FAR);
        vm.stopPrank();
        _checkBooks();
    }

    // -------------------------------------------------------------- limits

    function testCaps() public {
        uint256 id = _open(10e18); // $2,000 from Alice
        hub.setLimits(3000e8, 5000e8, 1e6);
        vm.prank(alice, alice);
        vm.expectRevert(Hub.OverWalletCap.selector);
        hub.makeSets(id, 5.1e18);
        vm.prank(alice, alice);
        hub.makeSets(id, 5e18);
        vm.prank(bob, bob);
        vm.expectRevert(Hub.OverTotalCap.selector);
        hub.makeSets(id, 10.1e18);
        vm.prank(bob, bob);
        hub.makeSets(id, 10e18);
        // Leaving frees the space again.
        skip(3661);
        vm.prank(bob, bob);
        hub.redeemSets(id, 2e18);
        assertEq(hub.walletUsd(bob), 1600e8, "wallet use");
        assertEq(hub.totalUsd(), 4600e8, "total use");
    }

    function testLimitsNeverBlockWithdrawals() public {
        uint256 id = _open(100e18);
        vm.startPrank(bob, bob);
        hub.makeSets(id, 1e18);
        uint256 a = hub.buy(id, 0, 1e18, 0, bob, FAR);
        uint256 sh = hub.addLiquidity(id, 1e18, 0, FAR);
        vm.stopPrank();
        skip(61);
        hub.setDepositsPaused(true);
        hub.updateAsset(NVDA, false, address(0xdead), 0); // no price at all
        vm.startPrank(bob, bob);
        vm.expectRevert(Hub.TooSmall.selector);
        hub.makeSets(id, 0);
        vm.expectRevert();
        hub.makeSets(id, 1e18);
        hub.redeemSets(id, 0.1e18);
        hub.sell(id, 0, a, 0, bob, FAR);
        hub.removeLiquidity(id, sh, 0, FAR);
        vm.stopPrank();
        _checkBooks();
    }

    function testOwnerPowersAreLimited() public {
        vm.expectRevert(Hub.BadInput.selector);
        hub.setFee(101);
        vm.expectRevert(Hub.BadInput.selector);
        hub.setLimits(1, 1, 2e8);
        hub.setFee(100);
        vm.startPrank(bob, bob);
        vm.expectRevert();
        hub.setFee(1);
        vm.expectRevert();
        hub.setLimits(1, 1, 1);
        vm.expectRevert();
        hub.setGuardian(bob);
        vm.expectRevert();
        hub.setTrusted(bob, true);
        vm.expectRevert();
        hub.setDepositsPaused(true);
        vm.expectRevert();
        hub.listAsset(address(usd), address(0), 1e8, address(0));
        vm.expectRevert();
        hub.updateAsset(NVDA, false, address(0), 0);
        vm.expectRevert(Hub.NotAllowed.selector);
        hub.holdWallet(alice);
        vm.expectRevert(Hub.NotAllowed.selector);
        hub.holdAsset(NVDA);
        vm.stopPrank();
    }

    function testDiscountCanOnlyLowerFees() public {
        uint256 id = _open(10e18);
        Discount d = new Discount();
        hub.setFeeDiscount(address(d));
        d.set(20);
        assertEq(hub.feeFor(bob), 20, "lower");
        d.set(9999);
        assertEq(hub.feeFor(bob), 50, "never higher");
        d.breakIt();
        assertEq(hub.feeFor(bob), 50, "broken is ignored");
        vm.startPrank(bob, bob);
        uint256 a = hub.buy(id, 0, 1e18, 0, bob, FAR);
        skip(61);
        hub.sell(id, 0, a, 0, bob, FAR);
        vm.stopPrank();
    }

    function testTokenThatTakesACutIsRejected() public {
        CutToken t = new CutToken();
        uint256 id = hub.listAsset(address(t), address(0), 100e8, address(0));
        t.mint(alice, 100e18);
        vm.startPrank(alice, alice);
        t.approve(address(hub), type(uint256).max);
        vm.expectRevert(Hub.BadToken.selector);
        hub.createMarket(_spec(id, 100, _w3(), 1e18));
        vm.stopPrank();
    }

    function testPartsOnlyMoveWithPermission() public {
        uint256 id = _open(10e18);
        PartToken p = _part(id, 0);
        vm.prank(alice, alice);
        hub.makeSets(id, 1e18);
        vm.startPrank(bob, bob);
        vm.expectRevert(PartToken.OnlyHub.selector);
        p.mint(bob, 1);
        vm.expectRevert(PartToken.OnlyHub.selector);
        p.burn(alice, 1);
        vm.expectRevert(PartToken.OnlyHub.selector);
        p.initialize(1, "x", "y");
        vm.expectRevert();
        p.transferFrom(alice, bob, 1);
        vm.stopPrank();
        assertEq(p.allowance(alice, 0x000000000022D473030F116dDEE9F6B43aC78BA3), 0, "no built-in allowance");
        vm.prank(alice, alice);
        p.transfer(bob, 5e18);
        assertEq(p.balanceOf(bob), 5e18, "ordinary transfer");
    }

    // ------------------------------------------- long random stories

    function testFuzzStory(uint256 seed) public {
        uint256 id = _open(20e18);
        vm.prank(bob, bob);
        uint256 id2 = hub.createMarket{value: 5 ether}(_spec(ETH, 7, _w3(), 5 ether));
        address[2] memory who = [alice, bob];
        for (uint256 i; i < 30; ++i) {
            uint256 x = uint256(keccak256(abi.encode(seed, i)));
            address a = who[x & 1];
            uint256 m = (x >> 1) & 1 == 0 ? id : id2;
            uint256 k = (x >> 8) % 3;
            uint256 amt = 1e15 + (x >> 64) % 4e18;
            uint256 v = m == id2 ? amt : 0;
            uint256 have = _part(m, k).balanceOf(a);
            (uint256 sh,) = hub.getPosition(m, a);
            uint256 act = (x >> 16) % 9;
            vm.startPrank(a, a);
            if (act == 0) try hub.buy{value: v}(m, k, amt, 0, a, FAR) {} catch {}
            if (act == 1) try hub.sell(m, k, have * (1 + (x >> 32) % 4) / 4, 0, a, FAR) {} catch {}
            if (act == 2) try hub.makeSets{value: v}(m, amt) {} catch {}
            if (act == 3) try hub.redeemSets(m, amt / 4) {} catch {}
            if (act == 4) try hub.addLiquidity{value: v}(m, amt, 0, FAR) {} catch {}
            if (act == 5) try hub.removeLiquidity(m, sh * (1 + (x >> 32) % 4) / 4, 0, FAR) {} catch {}
            if (act == 6) try hub.claimFees(m) {} catch {}
            if (act == 7) try hub.switchPart(m, k, (k + 1) % 3, have / 2, 0, FAR) {} catch {}
            if (act == 8 && hub.ticketCount() != 0) try hub.collect((x >> 32) % hub.ticketCount()) {} catch {}
            vm.stopPrank();
            skip((x >> 200) % 3 == 0 ? 50 hours : (x >> 210) % 100);
        }
        _checkBooks();
        // Everybody can always leave, and is paid within 48 hours.
        for (uint256 u; u < 2; ++u) {
            for (uint256 m; m < 2; ++m) {
                (uint256 sh,) = hub.getPosition(m, who[u]);
                vm.startPrank(who[u], who[u]);
                if (sh != 0) hub.removeLiquidity(m, sh, 0, FAR);
                uint256 least = type(uint256).max;
                for (uint256 k; k < 3; ++k) {
                    uint256 b = _part(m, k).balanceOf(who[u]);
                    if (b < least) least = b;
                }
                least /= hub.getMarket(m).scale;
                if (least != 0) hub.redeemSets(m, least);
                vm.stopPrank();
            }
        }
        skip(48 hours);
        for (uint256 t; t < hub.ticketCount(); ++t) if (!hub.getTicket(t).paid) hub.collect(t);
        _checkBooks();
    }
}

contract Discount {
    uint256 v;
    bool broken;

    function set(uint256 x) external {
        v = x;
    }

    function breakIt() external {
        broken = true;
    }

    function feeFor(address, uint256) external view returns (uint256) {
        while (broken) {}
        return v;
    }
}

contract CutToken {
    mapping(address => uint256) public balanceOf;
    uint8 public constant decimals = 18;

    function mint(address a, uint256 v) external {
        balanceOf[a] += v;
    }

    function approve(address, uint256) external pure returns (bool) {
        return true;
    }

    function transferFrom(address a, address b, uint256 v) external returns (bool) {
        balanceOf[a] -= v;
        balanceOf[b] += v * 99 / 100;
        return true;
    }
}
