// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {FixedPointMathLib as F} from "solady/utils/FixedPointMathLib.sol";

/// @title Pricing
/// @notice Weighted constant-product maths over full sets of parts.
/// The pool's score is Σ wₖ·ln(rₖ). No trade may lower it. Every rounding step favours the pool.
/// Amounts are in part units (18 decimals). Weights add up to 1e18.
library Pricing {
    uint256 internal constant WAD = 1e18;
    /// @dev No reserve may fall below this many of the smallest part units.
    uint256 internal constant MIN_RESERVE = 1e6;

    error TradeTooLarge();
    error ScoreFell();

    /// @notice Parts of `k` received when `s` full sets join the pool.
    function buyOut(uint256[] memory r, uint256[] memory w, uint256 k, uint256 s) internal pure returns (uint256 out) {
        uint256 l; // Σ_{j≠k} wⱼ·ln((rⱼ+s)/rⱼ), rounded down
        for (uint256 j; j < r.length; ++j) {
            if (j != k) l += (w[j] * _lnDown(F.divWad(r[j] + s, r[j]))) / WAD;
        }
        uint256 shrink = uint256(F.expWad(-int256(F.divWad(l, w[k])))) + 1;
        uint256 left = F.fullMulDivUp(r[k], shrink, WAD) + 1;
        if (left < MIN_RESERVE) revert TradeTooLarge();
        if (left > r[k]) left = r[k];
        out = r[k] + s - left;
    }

    /// @notice Largest number of full sets that can leave the pool after `q` parts of `k` arrive.
    function sellOut(uint256[] memory r, uint256[] memory w, uint256 k, uint256 q) internal pure returns (uint256) {
        uint256 hi = q; // always infeasible: every other reserve would shrink with nothing in return
        for (uint256 j; j < r.length; ++j) {
            if (j != k) {
                if (r[j] <= MIN_RESERVE) revert TradeTooLarge();
                hi = F.min(hi, r[j] - MIN_RESERVE);
            }
        }
        uint256 lo; // always feasible
        uint256 x = hi;
        // Newton's method, kept inside [lo, hi], with halving as the fallback.
        for (uint256 i; i < 96 && hi - lo > 1; ++i) {
            (int256 f, uint256 slope) = _gain(r, w, k, q, x);
            if (f >= 0) lo = x;
            else hi = x;
            uint256 next;
            if (slope != 0) {
                uint256 step = F.fullMulDiv(F.abs(f), WAD, slope);
                // Undershoot slightly so the search closes in from the feasible side too.
                next = f >= 0 ? x + step : (x > step ? x - step : 0);
                if (f < 0 && next > 2) next -= 1 + next / 1e17;
            }
            if (next <= lo || next >= hi) {
                if (hi - lo <= 1 + hi / 1e15) break;
                next = lo + (hi - lo) / 2;
            }
            x = next;
        }
        return lo;
    }

    /// @notice Second, separate check used after every trade.
    function score(uint256[] memory r, uint256[] memory w) internal pure returns (int256 total) {
        for (uint256 j; j < r.length; ++j) {
            total += int256(w[j]) * F.lnWad(int256(r[j]));
        }
    }

    function requireScore(int256 before_, uint256[] memory r, uint256[] memory w) internal pure {
        // Tolerance covers only the last digit of the logarithm.
        if (score(r, w) + 2e18 < before_) revert ScoreFell();
    }

    /// @notice Price of each part as a share of one full set, 1e18 = the whole set.
    function shares(uint256[] memory r, uint256[] memory w) internal pure returns (uint256[] memory p) {
        uint256 n = r.length;
        p = new uint256[](n);
        uint256 smallest = type(uint256).max;
        for (uint256 j; j < n; ++j) {
            smallest = F.min(smallest, r[j]);
        }
        uint256 sum;
        for (uint256 j; j < n; ++j) {
            p[j] = F.fullMulDiv(w[j] * 1e9, smallest, r[j]);
            sum += p[j];
        }
        for (uint256 j; j < n; ++j) {
            p[j] = F.fullMulDiv(p[j], WAD, sum);
        }
    }

    /// @dev Score change if `x` sets leave after `q` of part `k` arrive (rounded against the trader), and its slope.
    function _gain(uint256[] memory r, uint256[] memory w, uint256 k, uint256 q, uint256 x)
        private
        pure
        returns (int256 f, uint256 slope)
    {
        for (uint256 j; j < r.length; ++j) {
            if (j == k) {
                uint256 rest = r[k] + q - x;
                f += int256((w[k] * _lnDown(F.divWad(rest, r[k]))) / WAD);
                slope += F.fullMulDiv(w[k], WAD, rest);
            } else {
                uint256 rest = r[j] - x;
                f -= int256(F.mulDivUp(w[j], _lnUp(F.divWadUp(r[j], rest)), WAD));
                slope += F.fullMulDiv(w[j], WAD, rest);
            }
        }
    }

    function _lnDown(uint256 x) private pure returns (uint256) {
        if (x <= WAD) return 0;
        int256 l = F.lnWad(int256(x)) - 1;
        return l > 0 ? uint256(l) : 0;
    }

    function _lnUp(uint256 x) private pure returns (uint256) {
        return uint256(F.lnWad(int256(x))) + 1;
    }
}
