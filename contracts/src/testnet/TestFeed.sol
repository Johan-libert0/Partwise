// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Ownable} from "solady/auth/Ownable.sol";

/// @title TestFeeds
/// @notice TEST NETWORK ONLY. The test network has no price feeds, so a scheduled job copies real prices here.
contract TestFeeds is Ownable {
    address public updater;
    TestFeed[] public feeds;

    event Updated(uint256 indexed index, uint256 price);

    error NotUpdater();
    error BadInput();

    constructor(address owner_) {
        _initializeOwner(owner_);
        updater = owner_;
    }

    function setUpdater(address account) external onlyOwner {
        updater = account;
    }

    function add(uint256 price) external onlyOwner returns (TestFeed feed) {
        feed = new TestFeed(price);
        feeds.push(feed);
        emit Updated(feeds.length - 1, price);
    }

    function set(uint256[] calldata indexes, uint256[] calldata prices) external {
        if (msg.sender != updater) revert NotUpdater();
        if (indexes.length != prices.length) revert BadInput();
        for (uint256 i; i < indexes.length; ++i) {
            feeds[indexes[i]].set(prices[i]);
            emit Updated(indexes[i], prices[i]);
        }
    }

    function count() external view returns (uint256) {
        return feeds.length;
    }
}

contract TestFeed {
    address public immutable parent;
    uint256 public price;
    uint256 public changedAt;

    error NotParent();
    error BadInput();

    constructor(uint256 price_) {
        parent = msg.sender;
        _set(price_);
    }

    function set(uint256 price_) external {
        if (msg.sender != parent) revert NotParent();
        _set(price_);
    }

    function _set(uint256 price_) private {
        if (price_ == 0 || price_ > type(uint96).max) revert BadInput();
        price = price_;
        changedAt = block.timestamp;
    }

    function decimals() external pure returns (uint8) {
        return 8;
    }

    /// @dev Reports the current time so test deposits keep working if the scheduled job is paused.
    function latestRoundData() external view returns (uint80, int256, uint256, uint256, uint80) {
        return (1, int256(price), changedAt, block.timestamp, 1);
    }
}
