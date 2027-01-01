// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {ERC20} from "solady/tokens/ERC20.sol";

/// @title PartToken
/// @notice One tradable part of a market. A standard ERC-20 that users hold in their own wallet.
/// Only the Hub can create or destroy units, and only as part of a user's own action.
contract PartToken is ERC20 {
    address public immutable hub;
    bool private _ready;
    string private _name;
    string private _symbol;
    uint256 public marketId;

    error OnlyHub();
    error AlreadyReady();

    constructor() {
        hub = msg.sender;
        _ready = true; // the shared implementation itself can never be initialised
    }

    modifier onlyHub() {
        if (msg.sender != hub) revert OnlyHub();
        _;
    }

    function initialize(uint256 marketId_, string calldata name_, string calldata symbol_) external onlyHub {
        if (_ready) revert AlreadyReady();
        _ready = true;
        marketId = marketId_;
        _name = name_;
        _symbol = symbol_;
    }

    function name() public view override returns (string memory) {
        return _name;
    }

    function symbol() public view override returns (string memory) {
        return _symbol;
    }

    function mint(address to, uint256 amount) external onlyHub {
        _mint(to, amount);
    }

    function burn(address from, uint256 amount) external onlyHub {
        _burn(from, amount);
    }

    /// @dev No contract gets a built-in allowance over users' parts.
    function _givePermit2InfiniteAllowance() internal pure override returns (bool) {
        return false;
    }
}
