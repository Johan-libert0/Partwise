// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Base} from "./Base.sol";
import {Pricing} from "../src/Pricing.sol";

contract PricingTest is Base {
    function buyOut(uint256[] memory r, uint256[] memory w, uint256 k, uint256 s) external pure returns (uint256) {
        return Pricing.buyOut(r, w, k, s);
    }

    function sellOut(uint256[] memory r, uint256[] memory w, uint256 k, uint256 q) external pure returns (uint256) {
        return Pricing.sellOut(r, w, k, q);
    }

    /// Contract answers against exact answers: never more than exact, and at most a hair less.
    function testAgainstExactAnswers() public view {
        uint256[] memory v = vm.parseJsonUintArray(vm.readFile("test/vectors.json"), ".flat");
        uint256 i;
        uint256 rows;
        while (i < v.length) {
            uint256 n = v[i];
            uint256[] memory r = new uint256[](n);
            uint256[] memory w = new uint256[](n);
            for (uint256 j; j < n; ++j) {
                r[j] = v[i + 5 + j];
                w[j] = v[i + 5 + n + j];
            }
            (uint256 k, uint256 a) = (v[i + 1], v[i + 2]);
            uint256 b = this.buyOut(r, w, k, a);
            uint256 s = this.sellOut(r, w, k, a);
            assertLe(b, v[i + 3], "buy pays more than exact");
            assertLe(s, v[i + 4], "sell pays more than exact");
            // Allowed shortfall: a trillionth of the trade plus the last digits of the pool, larger for tiny weights.
            uint256 slack = a / 1e12 + (r[k] / 1e18 + 1) * 40 * (1e18 / w[k] + 1);
            uint256 biggest;
            for (uint256 j; j < n; ++j) if (r[j] > biggest) biggest = r[j];
            assertGe(b + slack, v[i + 3], "buy too low");
            assertGe(s + slack + biggest / 1e18 * 40 * (1e18 / w[k] + 1), v[i + 4], "sell too low");
            i += 5 + 2 * n;
            ++rows;
        }
        assertEq(rows, 80, "rows");
    }

    /// Same trade as the one run on the reference program: 17,033.759394 on reserves of 500,000.
    function testMatchesReferenceProgram() public {
        uint256 id = _open(1000e18);
        vm.prank(bob, bob);
        uint256 out = hub.buy(id, 0, 20e18, 0, bob, FAR);
        assertEq(out * 5 / 1e12, 17033_759393, "reference trade");
    }

    function testFuzzBuyThenSellNeverProfits(uint256 seed, uint256 amount) public {
        (uint256[] memory r, uint256[] memory w, uint256 k) = _random(seed);
        uint256 s = bound(amount, 1e9, r[k] * 20);
        try this.buyOut(r, w, k, s) returns (uint256 out) {
            for (uint256 j; j < r.length; ++j) r[j] += s;
            r[k] -= out;
            uint256 back = this.sellOut(r, w, k, out);
            assertLe(back, s, "free money");
        } catch {}
    }

    function testFuzzSellThenBuyNeverProfits(uint256 seed, uint256 amount) public {
        (uint256[] memory r, uint256[] memory w, uint256 k) = _random(seed);
        uint256 q = bound(amount, 1e9, r[k] * 20);
        uint256 s = this.sellOut(r, w, k, q);
        r[k] += q;
        for (uint256 j; j < r.length; ++j) r[j] -= s;
        try this.buyOut(r, w, k, s) returns (uint256 out) {
            assertLe(out, q, "free parts");
        } catch {}
    }

    function testFuzzSplittingATradeNeverHelps(uint256 seed, uint256 amount) public {
        (uint256[] memory r, uint256[] memory w, uint256 k) = _random(seed);
        uint256 s = bound(amount, 1e12, r[k]);
        uint256 whole;
        try this.buyOut(r, w, k, s) returns (uint256 out) {
            whole = out;
        } catch (bytes memory why) {
            // A trade that would empty the pool of this part is refused, which is correct.
            assertTrue(bytes4(why) == Pricing.TradeTooLarge.selector, "only refused for size");
            return;
        }
        uint256 first = this.buyOut(r, w, k, s / 2);
        for (uint256 j; j < r.length; ++j) r[j] += s / 2;
        r[k] -= first;
        uint256 second;
        try this.buyOut(r, w, k, s - s / 2) returns (uint256 out) {
            second = out;
        } catch {
            return;
        }
        // Both answers are rounded down by the last digits of the logarithm, which weigh more for tiny weights.
        uint256 slack = ((r[k] + first) / 1e18 + 1) * 200 * (1e18 / w[k] + 1);
        assertLe(first + second, whole + slack, "splitting helps");
    }

    function testFuzzPricesAddUp(uint256 seed) public pure {
        (uint256[] memory r, uint256[] memory w,) = _random(seed);
        uint256[] memory p = Pricing.shares(r, w);
        uint256 sum;
        for (uint256 j; j < p.length; ++j) sum += p[j];
        assertLe(sum, 1e18, "over one set");
        assertGe(sum + 1e6, 1e18, "under one set");
    }

    function _random(uint256 seed) internal pure returns (uint256[] memory r, uint256[] memory w, uint256 k) {
        uint256 n = 2 + seed % 15;
        r = new uint256[](n);
        w = new uint256[](n);
        uint256 left = 1e18;
        for (uint256 j; j < n; ++j) {
            uint256 x = uint256(keccak256(abi.encode(seed, j)));
            r[j] = 1e15 + x % 1e25;
            uint256 most = left - 1e15 * (n - 1 - j);
            w[j] = j == n - 1 ? left : 1e15 + (x >> 128) % ((most - 1e15) * 2 / (n - j) + 1);
            left -= w[j];
        }
        k = (seed >> 100) % n;
    }
}
