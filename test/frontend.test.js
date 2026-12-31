const { expect } = require("chai");
const { ethers, artifacts } = require("hardhat");
const { loadFixture, time } = require("@nomicfoundation/hardhat-toolbox/network-helpers");

// Comprueba que la interfaz ofrezca exactamente las acciones que el contrato acepta
describe("Frontend", function () {
  const GOAL = ethers.parseEther("1");
  const DURATION = 7 * 24 * 60 * 60;

  let allowedActions, campaignStatus, abi;

  before(async function () {
    ({ allowedActions, campaignStatus } = await import("../frontend/campaign-state.js"));
    abi = await import("../frontend/abi.js");
  });

  async function deployFixture() {
    const [owner, backer, stranger] = await ethers.getSigners();
    const campaign = await ethers.deployContract("Crowdfunding", [owner.address, "Título", GOAL, DURATION, 0]);
    return { campaign, owner, backer, stranger };
  }

  const accepts = (call) => call.then(() => true, () => false);

  async function expectInSync({ campaign, owner, backer, stranger }, expectedStatus) {
    const data = {
      goal: await campaign.goal(),
      deadline: await campaign.deadline(),
      withdrawalDeadline: await campaign.withdrawalDeadline(),
      totalRaised: await campaign.totalRaised(),
      withdrawn: await campaign.withdrawn(),
      cancelled: await campaign.cancelled(),
    };
    const now = BigInt(await time.latest());
    expect(campaignStatus(data, now)).to.equal(expectedStatus);

    for (const signer of [owner, backer, stranger]) {
      const user = { isOwner: signer === owner, contribution: await campaign.contributions(signer.address) };
      const connected = campaign.connect(signer);
      expect(allowedActions(data, user, now)).to.deep.equal({
        contribute: await accepts(connected.contribute.staticCall({ value: 1n })),
        cancel: await accepts(connected.cancel.staticCall()),
        withdraw: await accepts(connected.withdraw.staticCall(signer.address)),
        refund: await accepts(connected.refund.staticCall()),
      });
    }
  }

  it("activa y luego meta no alcanzada", async function () {
    const ctx = await loadFixture(deployFixture);
    await ctx.campaign.connect(ctx.backer).contribute({ value: GOAL / 2n });
    await expectInSync(ctx, "active");
    await time.increaseTo(await ctx.campaign.deadline());
    await expectInSync(ctx, "failed");
  });

  it("meta alcanzada, pendiente de retiro y plazo vencido", async function () {
    const ctx = await loadFixture(deployFixture);
    await ctx.campaign.connect(ctx.backer).contribute({ value: GOAL });
    await expectInSync(ctx, "funded");
    await time.increaseTo(await ctx.campaign.deadline());
    await expectInSync(ctx, "withdrawable");
    await time.increaseTo(await ctx.campaign.withdrawalDeadline());
    await expectInSync(ctx, "expired");
  });

  it("fondos retirados", async function () {
    const ctx = await loadFixture(deployFixture);
    await ctx.campaign.connect(ctx.backer).contribute({ value: GOAL });
    await time.increaseTo(await ctx.campaign.deadline());
    await ctx.campaign.withdraw(ctx.owner.address);
    await expectInSync(ctx, "withdrawn");
  });

  it("cancelada", async function () {
    const ctx = await loadFixture(deployFixture);
    await ctx.campaign.connect(ctx.backer).contribute({ value: GOAL / 2n });
    await ctx.campaign.cancel();
    await expectInSync(ctx, "cancelled");
  });

  it("el ABI del frontend coincide con los contratos compilados", async function () {
    const errors = (await artifacts.readArtifact("Crowdfunding")).abi.filter((item) => item.type === "error");
    for (const [name, fragments] of [["Crowdfunding", abi.CAMPAIGN_ABI], ["CrowdfundingFactory", abi.FACTORY_ABI]]) {
      const compiled = new ethers.Interface([...(await artifacts.readArtifact(name)).abi, ...(name === "Crowdfunding" ? [] : errors)]);
      const used = new ethers.Interface(fragments);
      used.forEachFunction((fn) => {
        const real = compiled.getFunction(fn.selector);
        expect(real, fn.name).to.not.equal(null);
        expect(fn.outputs.map((o) => o.type)).to.deep.equal(real.outputs.map((o) => o.type));
        expect(fn.stateMutability).to.equal(real.stateMutability);
      });
      const names = (iface) => iface.fragments.filter((f) => f.type === "error").map((f) => f.name).sort();
      expect(names(used)).to.deep.equal(names(compiled));
    }
  });
});
