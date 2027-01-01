// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {WETH} from "solady/tokens/WETH.sol";

/// @notice TEST NETWORK ONLY. The test network has no official ETH wrapper. V2.0 uses the official one.
contract TestWETH is WETH {}
