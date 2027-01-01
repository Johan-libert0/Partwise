// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {ERC20} from "solady/tokens/ERC20.sol";
import {Ownable} from "solady/auth/Ownable.sol";

/// @title TestToken
/// @notice TEST NETWORK ONLY. A clearly labelled practice token with no value.
/// Follows the same dividend and split interface (ERC-8056) as the real Stock Tokens.
contract TestToken is ERC20, Ownable {
    string private _name;
    string private _symbol;
    uint8 private immutable _decimals;
    mapping(address => bool) public minter;

    uint256 private _multiplier = 1e18;
    uint256 private _nextMultiplier = 1e18;
    uint256 public effectiveAt;

    event UIMultiplierUpdated(uint256 oldMultiplier, uint256 newMultiplier, uint256 effectiveAtTimestamp);
    event TransferWithScaledUI(address indexed from, address indexed to, uint256 value, uint256 uiValue);

    error NotMinter();
    error BadInput();

    constructor(address owner_, string memory name_, string memory symbol_, uint8 decimals_) {
        _initializeOwner(owner_);
        _name = name_;
        _symbol = symbol_;
        _decimals = decimals_;
    }

    function name() public view override returns (string memory) {
        return _name;
    }

    function symbol() public view override returns (string memory) {
        return _symbol;
    }

    function decimals() public view override returns (uint8) {
        return _decimals;
    }

    function setMinter(address account, bool on) external onlyOwner {
        minter[account] = on;
    }

    function mint(address to, uint256 amount) external {
        if (!minter[msg.sender]) revert NotMinter();
        _mint(to, amount);
    }

    function burn(uint256 amount) external {
        _burn(msg.sender, amount);
    }

    // ---- dividends and splits

    function uiMultiplier() public view returns (uint256) {
        return block.timestamp >= effectiveAt ? _nextMultiplier : _multiplier;
    }

    function newUIMultiplier() external view returns (uint256) {
        return _nextMultiplier;
    }

    function setUIMultiplier(uint256 next, uint256 when) external onlyOwner {
        if (next == 0 || when < block.timestamp) revert BadInput();
        _multiplier = uiMultiplier();
        _nextMultiplier = next;
        effectiveAt = when;
        emit UIMultiplierUpdated(_multiplier, next, when);
    }

    function balanceOfUI(address account) external view returns (uint256) {
        return balanceOf(account) * uiMultiplier() / 1e18;
    }

    function totalSupplyUI() external view returns (uint256) {
        return totalSupply() * uiMultiplier() / 1e18;
    }

    function _afterTokenTransfer(address from, address to, uint256 amount) internal override {
        emit TransferWithScaledUI(from, to, amount, amount * uiMultiplier() / 1e18);
    }

    function _givePermit2InfiniteAllowance() internal pure override returns (bool) {
        return false;
    }
}
