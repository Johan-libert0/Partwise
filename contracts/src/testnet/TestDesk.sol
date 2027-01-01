// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {SafeTransferLib as S} from "solady/utils/SafeTransferLib.sol";
import {FixedPointMathLib as F} from "solady/utils/FixedPointMathLib.sol";
import {Hub} from "../Hub.sol";
import {TestToken} from "./TestToken.sol";

/// @title TestDesk
/// @notice TEST NETWORK ONLY. Gives out practice dollars and swaps them for practice tokens at the reference price.
contract TestDesk {
    Hub public immutable hub;
    TestToken public immutable dollars; // 6 decimals

    uint256 public constant CLAIM = 1_000e6;
    uint256 public constant CLAIM_WAIT = 1 days;
    mapping(address => uint256) public nextClaimAt;

    event Claimed(address indexed account, uint256 amount);
    event Swapped(address indexed account, address indexed token, bool bought, uint256 dollars, uint256 tokens);

    error TooSoon();
    error NotSold();
    error PriceMoved();

    constructor(Hub hub_, TestToken dollars_) {
        hub = hub_;
        dollars = dollars_;
    }

    function claim() external {
        if (block.timestamp < nextClaimAt[msg.sender]) revert TooSoon();
        nextClaimAt[msg.sender] = block.timestamp + CLAIM_WAIT;
        dollars.mint(msg.sender, CLAIM);
        emit Claimed(msg.sender, CLAIM);
    }

    function quoteBuy(TestToken token, uint256 dollarsIn) public view returns (uint256) {
        return F.fullMulDiv(dollarsIn * 100, 10 ** token.decimals(), _price(token));
    }

    function quoteSell(TestToken token, uint256 tokensIn) public view returns (uint256) {
        return F.fullMulDiv(tokensIn, _price(token), 10 ** token.decimals()) / 100;
    }

    function buy(TestToken token, uint256 dollarsIn, uint256 minOut) external returns (uint256 out) {
        out = quoteBuy(token, dollarsIn);
        if (out < minOut || out == 0) revert PriceMoved();
        S.safeTransferFrom(address(dollars), msg.sender, address(this), dollarsIn);
        dollars.burn(dollarsIn);
        token.mint(msg.sender, out);
        emit Swapped(msg.sender, address(token), true, dollarsIn, out);
    }

    /// @notice Sells the caller's whole allowance if `tokensIn` is the maximum, so a Zap can sell what it received.
    function sell(TestToken token, uint256 tokensIn, uint256 minOut) external returns (uint256 out) {
        if (tokensIn == type(uint256).max) tokensIn = token.allowance(msg.sender, address(this));
        out = quoteSell(token, tokensIn);
        if (out < minOut || out == 0) revert PriceMoved();
        S.safeTransferFrom(address(token), msg.sender, address(this), tokensIn);
        token.burn(tokensIn);
        dollars.mint(msg.sender, out);
        emit Swapped(msg.sender, address(token), false, out, tokensIn);
    }

    function _price(TestToken token) internal view returns (uint256) {
        uint256 id = hub.assetIdPlusOne(address(token));
        if (id == 0 || !token.minter(address(this))) revert NotSold();
        return hub.priceOf(id - 1);
    }
}
