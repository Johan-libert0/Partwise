// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Base} from "./Base.sol";
import {Hub} from "../src/Hub.sol";

contract HoldTest is Base {
    uint256 id;

    function setUp() public override {
        super.setUp();
        hub.setLimits(1_000_000e8, 20_000e8, 1e6); // large = over $1,000
        id = _open(50e18); // $10,000
        vm.prank(bob, bob);
        hub.makeSets(id, 20e18); // $4,000
        skip(2 hours);
    }

    function testNormalWithdrawalIsImmediate() public {
        uint256 b = nvda.balanceOf(bob);
        vm.prank(bob, bob);
        assertTrue(hub.redeemSets(id, 20e18), "paid now");
        assertEq(nvda.balanceOf(bob), b + 20e18, "paid");
    }

    function testFastExitHoldsOnlyThatWallet() public {
        vm.startPrank(bob, bob);
        hub.makeSets(id, 1e18);
        skip(59);
        assertTrue(!hub.redeemSets(id, 1e18), "queued");
        vm.stopPrank();
        Hub.Ticket memory t = hub.getTicket(0);
        assertEq(t.reason, hub.REASON_FAST(), "reason");
        assertEq(t.readyAt, vm.getBlockTimestamp() + 48 hours, "48 hours");
        uint256 sh;
        (sh,) = hub.getPosition(id, alice);
        vm.prank(alice, alice);
        (, bool now_) = hub.removeLiquidity(id, sh / 10, 0, FAR);
        assertTrue(now_, "others are not affected");
        vm.expectRevert(Hub.NotReady.selector);
        hub.collect(0);
        skip(48 hours);
        uint256 b = nvda.balanceOf(bob);
        hub.collect(0); // anyone may press it
        assertEq(nvda.balanceOf(bob), b + 1e18, "bob is paid in full");
        vm.expectRevert(Hub.BadInput.selector);
        hub.collect(0); // never twice
        _checkBooks();
    }

    function testAfterSixtySecondsItIsImmediate() public {
        vm.startPrank(bob, bob);
        hub.makeSets(id, 1e18);
        skip(60);
        assertTrue(hub.redeemSets(id, 1e18), "paid now");
        vm.stopPrank();
    }

    function testFastRuleIsPerAsset() public {
        vm.startPrank(bob, bob);
        hub.createMarket{value: 1 ether}(_spec(ETH, 10, _w3(), 1 ether));
        assertTrue(hub.redeemSets(id, 1e18), "a new ETH deposit does not hold NVDA");
        vm.stopPrank();
    }

    function testLargeOutflowHoldsTheAsset() public {
        (uint256 sh,) = hub.getPosition(id, alice);
        vm.prank(alice, alice);
        (, bool now_) = hub.removeLiquidity(id, sh, 0, FAR); // 50 of 70
        assertTrue(!now_, "queued");
        assertEq(hub.getTicket(0).reason, hub.REASON_LARGE(), "reason");
        vm.startPrank(bob, bob);
        assertTrue(!hub.redeemSets(id, 1e18), "whole asset waits");
        vm.expectRevert(Hub.DepositsClosed.selector);
        hub.makeSets(id, 1e18);
        hub.createMarket{value: 1 ether}(_spec(ETH, 10, _w3(), 1 ether)); // other assets are open
        vm.stopPrank();
        skip(48 hours);
        hub.collect(0);
        hub.collect(1);
        // Cannot be repeated for seven days, so nobody can keep an asset closed.
        vm.prank(bob, bob);
        assertTrue(hub.redeemSets(id, 19e18), "no second hold");
        _checkBooks();
    }

    function testManySmallWithdrawalsNeverTrigger() public {
        for (uint256 i; i < 20; ++i) {
            vm.prank(bob, bob);
            assertTrue(hub.redeemSets(id, 1e18), "paid now"); // $200 each
        }
    }

    function testUnknownContractIsQueuedAndReviewedOneIsNot() public {
        Robot r = new Robot(hub);
        nvda.mint(address(r), 10e18);
        r.go(id, PlainLike(address(nvda)));
        skip(61);
        assertTrue(!r.leave(id, 0.5e18), "queued");
        assertEq(hub.getTicket(0).reason, hub.REASON_CONTRACT(), "reason");
        hub.setTrusted(address(r), true);
        assertTrue(r.leave(id, 0.5e18), "reviewed");
        skip(48 hours);
        hub.collect(0);
        assertEq(nvda.balanceOf(address(r)), 10e18, "all money back");
    }

    function testConstructorTrickIsQueued() public {
        // Work out the robot's address first, so it already owns parts when its constructor runs.
        bytes32 salt = "x";
        address next = address(
            uint160(
                uint256(
                    keccak256(
                        abi.encodePacked(
                            bytes1(0xff),
                            address(this),
                            salt,
                            keccak256(abi.encodePacked(type(ConstructorRobot).creationCode, abi.encode(hub, id)))
                        )
                    )
                )
            )
        );
        vm.startPrank(bob, bob);
        for (uint256 k; k < 3; ++k) _part(id, k).transfer(next, 100e18);
        vm.stopPrank();
        new ConstructorRobot{salt: salt}(hub, id);
        assertEq(hub.ticketCount(), 1, "queued");
        assertEq(hub.getTicket(0).reason, hub.REASON_CONTRACT(), "reason");
    }

    function testDelegatedWalletIsNotAContract() public {
        vm.etch(bob, abi.encodePacked(hex"ef0100", address(0x1234)));
        vm.prank(bob, bob);
        assertTrue(hub.redeemSets(id, 1e18), "ordinary wallet");
        vm.prank(bob, address(0x999)); // someone else pays the fee
        assertTrue(hub.redeemSets(id, 1e18), "sponsored wallet");
    }

    function testGuardianCanOnlyStartOneShortHold() public {
        vm.prank(guard, guard);
        hub.holdWallet(bob);
        skip(1 hours);
        vm.prank(bob, bob);
        assertTrue(!hub.redeemSets(id, 1e18), "queued");
        assertEq(hub.getTicket(0).readyAt, vm.getBlockTimestamp() + 47 hours, "ends with the hold");
        vm.prank(guard, guard);
        vm.expectRevert(Hub.NotAllowed.selector);
        hub.holdWallet(bob); // cannot extend
        skip(47 hours);
        hub.collect(0);
        vm.prank(guard, guard);
        vm.expectRevert(Hub.NotAllowed.selector);
        hub.holdWallet(bob); // cannot repeat
        vm.prank(bob, bob);
        assertTrue(hub.redeemSets(id, 1e18), "free again");
        skip(7 days);
        vm.startPrank(guard, guard);
        hub.holdWallet(bob);
        hub.holdAsset(NVDA);
        vm.expectRevert(Hub.NotAllowed.selector);
        hub.holdAsset(NVDA);
        vm.stopPrank();
        assertEq(hub.getAsset(NVDA).holdUntil, vm.getBlockTimestamp() + 48 hours, "asset hold");
    }

    function testTokenCodeChangeHoldsOnce() public {
        Beacon b = new Beacon(address(nvda));
        uint256 a = _listProxy(b);
        uint256 m = hub.marketCount() - 1;
        b.set(address(btc)); // the issuer swaps the code
        vm.prank(alice, alice);
        vm.expectRevert(Hub.DepositsClosed.selector);
        hub.makeSets(m, 1e18);
        vm.prank(alice, alice);
        assertTrue(!hub.redeemSets(m, 1e18), "queued");
        assertEq(hub.getTicket(0).reason, hub.REASON_CODE(), "reason");
        skip(48 hours);
        hub.collect(0);
        vm.prank(alice, alice);
        assertTrue(hub.redeemSets(m, 1e18), "open again without the owner");
        skip(8 days);
        vm.prank(alice, alice);
        assertTrue(hub.redeemSets(m, 1e18), "the same change never holds twice");
        vm.prank(alice, alice);
        vm.expectRevert(Hub.DepositsClosed.selector); // deposits wait for a review
        hub.makeSets(m, 1e18);
        hub.approveCode(a, hub.codeIdOf(hub.getAsset(a).token, address(b)));
        vm.prank(alice, alice);
        hub.makeSets(m, 1e18);
    }

    function testBrokenBeaconCannotTrapMoney() public {
        Beacon b = new Beacon(address(nvda));
        _listProxy(b);
        uint256 m = hub.marketCount() - 1;
        vm.etch(address(b), hex"fe"); // every call fails
        vm.prank(alice, alice);
        assertTrue(!hub.redeemSets(m, 1e18), "queued, not blocked");
        skip(48 hours);
        hub.collect(0);
    }

    function testAnyoneCanReportChangedCode() public {
        Beacon b = new Beacon(address(nvda));
        uint256 a = _listProxy(b);
        assertTrue(hub.checkCode(a), "same");
        b.set(address(btc));
        vm.prank(bob, bob);
        assertTrue(!hub.checkCode(a), "changed");
        assertGe(hub.getAsset(a).holdUntil, vm.getBlockTimestamp() + 48 hours, "held");
    }

    function _listProxy(Beacon b) internal returns (uint256 a) {
        PlainToken t = new PlainToken();
        t.mint(alice, 100e18);
        a = hub.listAsset(address(t), address(0), 1e8, address(b));
        vm.startPrank(alice, alice);
        t.approve(address(hub), type(uint256).max);
        uint256 m = hub.createMarket(_spec(a, 10, _w3(), 20e18));
        hub.makeSets(m, 10e18);
        vm.stopPrank();
        skip(2 hours);
    }

    function testReenteringOnEthPaymentFails() public {
        Greedy g = new Greedy(hub);
        vm.deal(address(g), 3 ether);
        uint256 m = g.open(_spec(ETH, 10, _w3(), 1 ether));
        g.make(m);
        hub.setTrusted(address(g), false);
        skip(61);
        g.leave(m);
        skip(48 hours);
        hub.collect(0);
        assertTrue(g.tried(), "tried");
        assertTrue(!g.worked(), "blocked");
        _checkBooks();
    }
}

contract Robot {
    Hub hub;

    constructor(Hub h) {
        hub = h;
    }

    function go(uint256 id, PlainLike t) external {
        t.approve(address(hub), type(uint256).max);
        hub.makeSets(id, 1e18);
    }

    function leave(uint256 id, uint256 a) external returns (bool) {
        return hub.redeemSets(id, a);
    }
}

interface PlainLike {
    function approve(address, uint256) external returns (bool);
}

contract ConstructorRobot {
    constructor(Hub hub, uint256 id) {
        try hub.redeemSets(id, 1e18) returns (bool now_) {
            require(!now_, "paid");
        } catch {}
    }
}

contract Beacon {
    address public implementation;

    constructor(address i) {
        implementation = i;
    }

    function set(address i) external {
        implementation = i;
    }
}

contract PlainToken {
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;
    uint8 public constant decimals = 18;

    function mint(address a, uint256 v) external {
        balanceOf[a] += v;
    }

    function approve(address s, uint256 v) external returns (bool) {
        allowance[msg.sender][s] = v;
        return true;
    }

    function transfer(address b, uint256 v) external returns (bool) {
        balanceOf[msg.sender] -= v;
        balanceOf[b] += v;
        return true;
    }

    function transferFrom(address a, address b, uint256 v) external returns (bool) {
        allowance[a][msg.sender] -= v;
        balanceOf[a] -= v;
        balanceOf[b] += v;
        return true;
    }
}

contract Greedy {
    Hub hub;
    bool public tried;
    bool public worked;
    uint256 m;

    constructor(Hub h) {
        hub = h;
    }

    function open(Hub.NewMarket memory s) external returns (uint256) {
        return m = hub.createMarket{value: 1 ether}(s);
    }

    function make(uint256 id) external {
        hub.makeSets{value: 1 ether}(id, 1 ether);
    }

    function leave(uint256 id) external {
        hub.redeemSets(id, 0.5 ether);
    }

    receive() external payable {
        tried = true;
        try hub.redeemSets(m, 0.1 ether) {
            worked = true;
        } catch {}
    }
}
