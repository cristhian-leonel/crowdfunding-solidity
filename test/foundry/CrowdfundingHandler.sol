// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {Crowdfunding} from "../../contracts/Crowdfunding.sol";

/// @dev Foundry llama a estas funciones en orden y con valores aleatorios.
///      Las llamadas que el contrato rechaza se revierten y no cambian los contadores.
contract CrowdfundingHandler is Test {
    Crowdfunding public immutable campaign;
    address public immutable owner;
    address public immutable treasury = makeAddr("treasury");
    address[] public backers;

    // Contabilidad propia, independiente de la del contrato
    uint256 public contributed;
    uint256 public refunded;
    uint256 public withdrawn;

    constructor(Crowdfunding target) {
        campaign = target;
        owner = target.owner();
        backers.push(makeAddr("alice"));
        backers.push(makeAddr("bob"));
        backers.push(makeAddr("carol"));
    }

    function contribute(uint256 backerSeed, uint256 amount) external {
        address backer = _backer(backerSeed);
        amount = bound(amount, campaign.minContribution(), campaign.goal() / 2);
        deal(backer, amount);

        vm.prank(backer);
        campaign.contribute{value: amount}();
        contributed += amount;
    }

    function refund(uint256 backerSeed) external {
        address backer = _backer(backerSeed);
        uint256 balanceBefore = backer.balance;

        vm.prank(backer);
        campaign.refund();
        refunded += backer.balance - balanceBefore;
    }

    /// @dev Pocos intentos, para que en algunas secuencias el creador deje vencer el plazo
    function withdraw(uint256 seed) external {
        vm.assume(_oneIn(20, seed));
        uint256 balanceBefore = treasury.balance;

        vm.prank(owner);
        campaign.withdraw(payable(treasury));
        withdrawn += treasury.balance - balanceBefore;
    }

    /// @dev Cancela pocas veces, para que la mayoría de secuencias llegue a la fecha límite
    function cancel(uint256 seed) external {
        vm.assume(_oneIn(100, seed));
        vm.prank(owner);
        campaign.cancel();
    }

    function advanceTime(uint256 secondsForward) external {
        vm.warp(vm.getBlockTimestamp() + bound(secondsForward, 1 hours, 36 hours));
    }

    function backerCount() external view returns (uint256) {
        return backers.length;
    }

    /// @dev Se usa el hash porque Foundry prueba valores como 0 con mucha más frecuencia
    function _oneIn(uint256 n, uint256 seed) private pure returns (bool) {
        return uint256(keccak256(abi.encode(seed))) % n == 0;
    }

    function _backer(uint256 seed) private view returns (address) {
        return backers[seed % backers.length];
    }
}
