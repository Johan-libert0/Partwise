// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Ownable} from "solady/auth/Ownable.sol";

/// @title Contest
/// @notice Public record of trading contests and who entered. It never holds money.
/// Scores are worked out from the Hub's public trade history, so anyone can check them.
contract Contest is Ownable {
    struct Round {
        uint64 entryClosesAt;
        uint64 startsAt;
        uint64 endsAt;
        uint32 entrants;
        string title;
    }

    Round[] internal _rounds;
    mapping(uint256 => mapping(address => bool)) public entered;

    event RoundCreated(uint256 indexed round, string title, uint256 entryClosesAt, uint256 startsAt, uint256 endsAt);
    event Entered(uint256 indexed round, address indexed account, uint256 time);

    error BadInput();
    error EntryClosed();
    error AlreadyEntered();

    constructor(address owner_) {
        _initializeOwner(owner_);
    }

    function createRound(string calldata title, uint64 entryClosesAt, uint64 startsAt, uint64 endsAt)
        external
        onlyOwner
        returns (uint256 round)
    {
        uint256 len = bytes(title).length;
        if (len == 0 || len > 48) revert BadInput();
        if (startsAt < block.timestamp || endsAt <= startsAt || entryClosesAt > endsAt || entryClosesAt <= block.timestamp) {
            revert BadInput();
        }
        round = _rounds.length;
        _rounds.push(Round(entryClosesAt, startsAt, endsAt, 0, title));
        emit RoundCreated(round, title, entryClosesAt, startsAt, endsAt);
    }

    function enter(uint256 round) external {
        Round storage r = _rounds[round];
        if (block.timestamp >= r.entryClosesAt) revert EntryClosed();
        if (entered[round][msg.sender]) revert AlreadyEntered();
        entered[round][msg.sender] = true;
        ++r.entrants;
        emit Entered(round, msg.sender, block.timestamp);
    }

    function roundCount() external view returns (uint256) {
        return _rounds.length;
    }

    function getRound(uint256 round) external view returns (Round memory) {
        return _rounds[round];
    }
}
