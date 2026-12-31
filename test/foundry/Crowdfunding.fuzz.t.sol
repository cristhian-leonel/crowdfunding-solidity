// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {Crowdfunding} from "../../contracts/Crowdfunding.sol";
import {CrowdfundingFactory} from "../../contracts/CrowdfundingFactory.sol";

contract CrowdfundingFuzz is Test {
    address private owner = makeAddr("owner");
    address private backer = makeAddr("backer");

    function testFuzz_backerRecoversExactAmount(uint96 goal, uint96 amount, uint32 duration) public {
        goal = uint96(bound(goal, 2, type(uint96).max));
        amount = uint96(bound(amount, 1, goal - 1));
        Crowdfunding campaign = _campaign(goal, duration);

        hoax(backer, amount);
        campaign.contribute{value: amount}();
        vm.warp(campaign.deadline());
        vm.prank(backer);
        campaign.refund();

        assertEq(backer.balance, amount);
        assertEq(address(campaign).balance, 0);
    }

    function testFuzz_withdrawOnlyInsideWindow(uint32 duration, uint256 timestamp) public {
        Crowdfunding campaign = _campaign(1 ether, duration);
        timestamp = bound(timestamp, block.timestamp, campaign.withdrawalDeadline() + 365 days);
        hoax(backer, 1 ether);
        campaign.contribute{value: 1 ether}();
        vm.warp(timestamp);

        if (timestamp < campaign.deadline()) {
            vm.expectRevert(Crowdfunding.CampaignNotEnded.selector);
        } else if (timestamp >= campaign.withdrawalDeadline()) {
            vm.expectRevert(Crowdfunding.WithdrawalPeriodEnded.selector);
        }
        vm.prank(owner);
        campaign.withdraw(payable(owner));
    }

    function testFuzz_absentOwnerNeverLocksFunds(uint96 goal, uint96 excess, uint32 duration) public {
        goal = uint96(bound(goal, 1, type(uint96).max));
        uint256 amount = uint256(goal) + excess;
        Crowdfunding campaign = _campaign(goal, duration);
        hoax(backer, amount);
        campaign.contribute{value: amount}();

        vm.warp(campaign.withdrawalDeadline() - 1);
        vm.prank(backer);
        vm.expectRevert(Crowdfunding.GoalReached.selector);
        campaign.refund();

        vm.warp(campaign.withdrawalDeadline());
        vm.prank(backer);
        campaign.refund();
        assertEq(backer.balance, amount);
    }

    function testFuzz_onlyOwnerControlsCampaign(address stranger) public {
        vm.assume(stranger != owner);
        Crowdfunding campaign = _campaign(1 ether, 7 days);

        vm.startPrank(stranger);
        vm.expectRevert(Crowdfunding.NotOwner.selector);
        campaign.cancel();
        vm.expectRevert(Crowdfunding.NotOwner.selector);
        campaign.withdraw(payable(stranger));
    }

    function testFuzz_paginationNeverRevertsOrSkips(uint8 count, uint256 offset, uint256 limit) public {
        CrowdfundingFactory factory = new CrowdfundingFactory();
        uint256 total = bound(count, 0, 8);
        for (uint256 i = 0; i < total; i++) {
            factory.createCampaign("Huerto comunitario", 1 ether, 7 days, 0);
        }
        // La mitad de los casos cae cerca del rango válido; el resto usa cualquier uint256
        if (count % 2 == 0) {
            offset = bound(offset, 0, 10);
            limit = bound(limit, 0, 10);
        }

        Crowdfunding[] memory all = factory.getCampaigns(0, total);
        Crowdfunding[] memory page = factory.getCampaigns(offset, limit);

        uint256 remaining = offset < total ? total - offset : 0;
        assertEq(page.length, limit < remaining ? limit : remaining);
        for (uint256 i = 0; i < page.length; i++) {
            assertEq(address(page[i]), address(all[offset + i]));
        }
    }

    function _campaign(uint256 goal, uint256 duration) private returns (Crowdfunding) {
        return new Crowdfunding(owner, "Huerto comunitario", goal, bound(duration, 1, 365 days), 0);
    }
}
