const { expect } = require("chai");
const { ethers } = require("hardhat");
const { loadFixture, time } = require("@nomicfoundation/hardhat-toolbox/network-helpers");

describe("CrowdfundingFactory", function () {
  const TITLE = "Huerto comunitario";
  const GOAL = ethers.parseEther("10");
  const DURATION = 7 * 24 * 60 * 60; // 7 días
  const MIN_CONTRIBUTION = ethers.parseEther("0.01");

  async function deployFixture() {
    const [deployer, alice, bob, carol] = await ethers.getSigners();
    const factory = await ethers.deployContract("CrowdfundingFactory");
    return { factory, deployer, alice, bob, carol };
  }

  // Crea una campaña y devuelve su contrato
  async function createCampaign(factory, signer, goal = GOAL) {
    await factory.connect(signer).createCampaign(TITLE, goal, DURATION, MIN_CONTRIBUTION);
    const count = await factory.campaignCount();
    const [address] = await factory.getCampaigns(count - 1n, 1);
    return ethers.getContractAt("Crowdfunding", address);
  }

  // Alice crea las campañas 0 y 2; Bob crea la 1
  async function threeCampaignsFixture() {
    const base = await deployFixture();
    const addresses = [];
    for (const signer of [base.alice, base.bob, base.alice]) {
      addresses.push(await (await createCampaign(base.factory, signer)).getAddress());
    }
    return { ...base, addresses };
  }

  describe("createCampaign", function () {
    it("crea la campaña con los parámetros dados y quien llama como owner", async function () {
      const { factory, alice } = await loadFixture(deployFixture);
      const campaign = await createCampaign(factory, alice);

      expect(await campaign.owner()).to.equal(alice.address);
      expect(await campaign.title()).to.equal(TITLE);
      expect(await campaign.goal()).to.equal(GOAL);
      expect(await campaign.deadline()).to.equal((await time.latest()) + DURATION);
      expect(await campaign.minContribution()).to.equal(MIN_CONTRIBUTION);
    });

    it("emite CampaignCreated", async function () {
      const { factory, alice } = await loadFixture(deployFixture);
      const expected = await factory.connect(alice).createCampaign.staticCall(TITLE, GOAL, DURATION, MIN_CONTRIBUTION);
      const timestamp = (await time.latest()) + 100;
      await time.setNextBlockTimestamp(timestamp);

      await expect(factory.connect(alice).createCampaign(TITLE, GOAL, DURATION, MIN_CONTRIBUTION))
        .to.emit(factory, "CampaignCreated")
        .withArgs(expected, alice.address, TITLE, GOAL, timestamp + DURATION, MIN_CONTRIBUTION);
    });

    it("propaga los errores de validación y no registra la campaña", async function () {
      const { factory, alice } = await loadFixture(deployFixture);
      const crowdfunding = await ethers.getContractFactory("Crowdfunding");

      await expect(factory.connect(alice).createCampaign(TITLE, 0, DURATION, 0)).to.be.revertedWithCustomError(
        crowdfunding,
        "GoalMustBePositive"
      );
      expect(await factory.campaignCount()).to.equal(0);
    });
  });

  describe("registro", function () {
    it("cuenta las campañas en total y por owner", async function () {
      const { factory, alice, bob, carol } = await loadFixture(threeCampaignsFixture);

      expect(await factory.campaignCount()).to.equal(3);
      expect(await factory.campaignCountByOwner(alice.address)).to.equal(2);
      expect(await factory.campaignCountByOwner(bob.address)).to.equal(1);
      expect(await factory.campaignCountByOwner(carol.address)).to.equal(0);
    });

    it("isCampaign solo reconoce campañas creadas por la factory", async function () {
      const { factory, alice, addresses } = await loadFixture(threeCampaignsFixture);
      const external = await ethers.deployContract("Crowdfunding", [alice.address, TITLE, GOAL, DURATION, 0]);

      expect(await factory.isCampaign(addresses[0])).to.equal(true);
      expect(await factory.isCampaign(await external.getAddress())).to.equal(false);
    });

    it("pagina las campañas en orden de creación", async function () {
      const { factory, addresses } = await loadFixture(threeCampaignsFixture);

      expect(await factory.getCampaigns(0, 2)).to.deep.equal(addresses.slice(0, 2));
      expect(await factory.getCampaigns(2, 2)).to.deep.equal(addresses.slice(2));
    });

    it("filtra las campañas por owner", async function () {
      const { factory, alice, bob, addresses } = await loadFixture(threeCampaignsFixture);

      expect(await factory.getCampaignsByOwner(alice.address, 0, 10)).to.deep.equal([addresses[0], addresses[2]]);
      expect(await factory.getCampaignsByOwner(alice.address, 1, 10)).to.deep.equal([addresses[2]]);
      expect(await factory.getCampaignsByOwner(bob.address, 0, 10)).to.deep.equal([addresses[1]]);
    });

    it("soporta límites extremos y offset fuera de rango", async function () {
      const { factory, addresses } = await loadFixture(threeCampaignsFixture);

      expect(await factory.getCampaigns(1, ethers.MaxUint256)).to.deep.equal(addresses.slice(1));
      expect(await factory.getCampaigns(0, 0)).to.deep.equal([]);
      expect(await factory.getCampaigns(3, 1)).to.deep.equal([]);
      expect(await factory.getCampaigns(ethers.MaxUint256, 1)).to.deep.equal([]);
    });
  });

  describe("campañas independientes", function () {
    it("el creador retira de su campaña sin afectar los fondos de otra", async function () {
      const { factory, alice, bob, carol } = await loadFixture(deployFixture);
      const funded = await createCampaign(factory, alice);
      const unfunded = await createCampaign(factory, bob);
      const partial = ethers.parseEther("1");

      await funded.connect(carol).contribute({ value: GOAL });
      await unfunded.connect(carol).contribute({ value: partial });
      await time.increase(DURATION);

      await expect(funded.connect(alice).withdraw(alice.address)).to.changeEtherBalances(
        [alice, funded, unfunded],
        [GOAL, -GOAL, 0]
      );
      await expect(unfunded.connect(carol).refund()).to.changeEtherBalances([carol, unfunded], [partial, -partial]);
    });

    it("quien desplegó la factory no tiene control sobre las campañas", async function () {
      const { factory, deployer, alice } = await loadFixture(deployFixture);
      const campaign = await createCampaign(factory, alice);

      await expect(campaign.connect(deployer).cancel()).to.be.revertedWithCustomError(campaign, "NotOwner");
      await expect(campaign.connect(alice).cancel()).to.emit(campaign, "Cancelled").withArgs(alice.address);
    });
  });
});
