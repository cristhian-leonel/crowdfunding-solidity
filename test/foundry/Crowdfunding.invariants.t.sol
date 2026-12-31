// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {Crowdfunding} from "../../contracts/Crowdfunding.sol";
import {CrowdfundingHandler} from "./CrowdfundingHandler.sol";

/// @notice Propiedades que deben cumplirse tras cualquier secuencia de operaciones
contract CrowdfundingInvariants is Test {
    Crowdfunding private campaign;
    CrowdfundingHandler private handler;

    function setUp() public {
        campaign = new Crowdfunding(makeAddr("owner"), "Huerto comunitario", 10 ether, 7 days, 0.01 ether);
        handler = new CrowdfundingHandler(campaign);
        targetContract(address(handler));
    }

    /// @dev Todo el ETH que entra sale una sola vez o sigue en el contrato
    function invariant_ethIsConserved() public view {
        assertEq(address(campaign).balance, handler.contributed() - handler.refunded() - handler.withdrawn());
        assertEq(campaign.totalRaised(), handler.contributed());
    }

    /// @dev Mientras no haya retiro, el contrato puede pagar todos los reembolsos
    function invariant_isSolvent() public view {
        if (!campaign.withdrawn()) assertEq(address(campaign).balance, _owedToBackers());
    }

    /// @dev Los fondos son del creador o de los aportantes, nunca de ambos
    function invariant_withdrawAndRefundAreExclusive() public view {
        assertTrue(handler.withdrawn() == 0 || handler.refunded() == 0);
    }

    /// @dev El creador solo cobra si se alcanzó la meta y no canceló
    function invariant_withdrawRequiresGoal() public view {
        if (handler.withdrawn() > 0) {
            assertGe(handler.withdrawn(), campaign.goal());
            assertFalse(campaign.cancelled());
        }
    }

    /// @dev Al final de cada secuencia: vencido el plazo, nadie se queda con fondos bloqueados
    function afterInvariant() public {
        vm.warp(campaign.withdrawalDeadline());
        if (!campaign.withdrawn()) {
            for (uint256 i = 0; i < handler.backerCount(); i++) {
                address backer = handler.backers(i);
                if (campaign.contributions(backer) == 0) continue;
                vm.prank(backer);
                campaign.refund();
            }
        }
        assertEq(address(campaign).balance, 0);
    }

    function _owedToBackers() private view returns (uint256 total) {
        for (uint256 i = 0; i < handler.backerCount(); i++) {
            total += campaign.contributions(handler.backers(i));
        }
    }
}
