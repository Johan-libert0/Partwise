// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

/// Small test helper so the project needs no extra test library.
interface Vm {
    function warp(uint256) external;
    function roll(uint256) external;
    function deal(address, uint256) external;
    function etch(address, bytes calldata) external;
    function prank(address, address) external;
    function startPrank(address, address) external;
    function stopPrank() external;
    function expectRevert() external;
    function expectRevert(bytes4) external;
    function createSelectFork(string calldata) external returns (uint256);
    function envOr(string calldata, string calldata) external returns (string memory);
    function readFile(string calldata) external view returns (string memory);
    function parseJsonUintArray(string calldata, string calldata) external pure returns (uint256[] memory);
    function writeFile(string calldata, string calldata) external;
    function getBlockTimestamp() external view returns (uint256);
    function toString(uint256) external pure returns (string memory);
    function skip(bool) external;
    function store(address, bytes32, bytes32) external;
    function load(address, bytes32) external view returns (bytes32);
}

contract Test {
    Vm internal constant vm = Vm(address(uint160(uint256(keccak256("hevm cheat code")))));
    bool public IS_TEST = true;

    error Failed(string why, uint256 a, uint256 b);

    function assertEq(uint256 a, uint256 b, string memory why) internal pure {
        if (a != b) revert Failed(why, a, b);
    }

    function assertGe(uint256 a, uint256 b, string memory why) internal pure {
        if (a < b) revert Failed(why, a, b);
    }

    function assertLe(uint256 a, uint256 b, string memory why) internal pure {
        if (a > b) revert Failed(why, a, b);
    }

    function assertTrue(bool ok, string memory why) internal pure {
        if (!ok) revert Failed(why, 0, 0);
    }

    function bound(uint256 x, uint256 lo, uint256 hi) internal pure returns (uint256) {
        return lo + x % (hi - lo + 1);
    }

    function skip(uint256 s) internal {
        vm.warp(vm.getBlockTimestamp() + s);
    }
}
