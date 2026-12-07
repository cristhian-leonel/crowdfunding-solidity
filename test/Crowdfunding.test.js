const { expect } = require("chai");
const { ethers } = require("hardhat");
const { loadFixture, time } = require("@nomicfoundation/hardhat-toolbox/network-helpers");

describe("Crowdfunding", function () {
  const GOAL = ethers.parseEther("10");
  const DURATION = 7 * 24 * 60 * 60; // 7 días
  const MIN_CONTRIBUTION = ethers.parseEther("0.01");

  // Despliega el contrato una vez y reutiliza el snapshot en cada test
  async function deployFixture() {
    const [owner, alice, bob] = await ethers.getSigners();
    const crowdfunding = await ethers.deployContract("Crowdfunding", [GOAL, DURATION, MIN_CONTRIBUTION]);
    return { crowdfunding, owner, alice, bob };
  }

  describe("Despliegue", function () {
    it("guarda owner, meta y fecha límite", async function () {
      const { crowdfunding, owner } = await loadFixture(deployFixture);
      const now = await time.latest();

      expect(await crowdfunding.owner()).to.equal(owner.address);
      expect(await crowdfunding.goal()).to.equal(GOAL);
      expect(await crowdfunding.deadline()).to.equal(now + DURATION);
      expect(await crowdfunding.minContribution()).to.equal(MIN_CONTRIBUTION);
    });

    it("rechaza meta en cero", async function () {
      const factory = await ethers.getContractFactory("Crowdfunding");
      await expect(factory.deploy(0, DURATION, 0)).to.be.revertedWithCustomError(factory, "GoalMustBePositive");
    });

    it("rechaza duración en cero", async function () {
      const factory = await ethers.getContractFactory("Crowdfunding");
      await expect(factory.deploy(GOAL, 0, MIN_CONTRIBUTION)).to.be.revertedWithCustomError(
        factory,
        "DurationMustBePositive"
      );
    });

    it("rechaza un aporte mínimo mayor que la meta", async function () {
      const factory = await ethers.getContractFactory("Crowdfunding");
      await expect(factory.deploy(GOAL, DURATION, GOAL + 1n)).to.be.revertedWithCustomError(
        factory,
        "MinContributionTooHigh"
      );
    });
  });

  describe("contribute", function () {
    it("registra el aporte y emite evento", async function () {
      const { crowdfunding, alice } = await loadFixture(deployFixture);
      const amount = ethers.parseEther("1");

      await expect(crowdfunding.connect(alice).contribute({ value: amount }))
        .to.emit(crowdfunding, "Contributed")
        .withArgs(alice.address, amount);

      expect(await crowdfunding.contributions(alice.address)).to.equal(amount);
      expect(await crowdfunding.totalRaised()).to.equal(amount);
    });

    it("rechaza aportes de cero", async function () {
      const { crowdfunding, alice } = await loadFixture(deployFixture);
      await expect(crowdfunding.connect(alice).contribute({ value: 0 })).to.be.revertedWithCustomError(
        crowdfunding,
        "ZeroContribution"
      );
    });

    it("rechaza aportes menores al mínimo", async function () {
      const { crowdfunding, alice } = await loadFixture(deployFixture);
      await expect(
        crowdfunding.connect(alice).contribute({ value: MIN_CONTRIBUTION - 1n })
      ).to.be.revertedWithCustomError(crowdfunding, "BelowMinContribution");
    });

    it("acepta un aporte exactamente igual al mínimo", async function () {
      const { crowdfunding, alice } = await loadFixture(deployFixture);
      await expect(crowdfunding.connect(alice).contribute({ value: MIN_CONTRIBUTION }))
        .to.emit(crowdfunding, "Contributed")
        .withArgs(alice.address, MIN_CONTRIBUTION);
    });

    it("rechaza aportes cuando ya se alcanzó la meta", async function () {
      const { crowdfunding, alice, bob } = await loadFixture(deployFixture);
      await crowdfunding.connect(alice).contribute({ value: GOAL });

      await expect(
        crowdfunding.connect(bob).contribute({ value: ethers.parseEther("1") })
      ).to.be.revertedWithCustomError(crowdfunding, "GoalAlreadyReached");
    });

    it("acepta completo el aporte que sobrepasa la meta", async function () {
      const { crowdfunding, alice, bob } = await loadFixture(deployFixture);
      await crowdfunding.connect(alice).contribute({ value: ethers.parseEther("9") });
      await crowdfunding.connect(bob).contribute({ value: ethers.parseEther("5") });

      expect(await crowdfunding.contributions(bob.address)).to.equal(ethers.parseEther("5"));
      expect(await crowdfunding.totalRaised()).to.equal(ethers.parseEther("14"));
    });

    it("rechaza aportes después de la fecha límite", async function () {
      const { crowdfunding, alice } = await loadFixture(deployFixture);
      await time.increase(DURATION);
      await expect(
        crowdfunding.connect(alice).contribute({ value: ethers.parseEther("1") })
      ).to.be.revertedWithCustomError(crowdfunding, "CampaignEnded");
    });
  });

  describe("withdraw", function () {
    it("el owner retira si se alcanzó la meta", async function () {
      const { crowdfunding, owner, alice } = await loadFixture(deployFixture);
      await crowdfunding.connect(alice).contribute({ value: GOAL });
      await time.increase(DURATION);

      await expect(crowdfunding.withdraw()).to.changeEtherBalances([owner, crowdfunding], [GOAL, -GOAL]);
      expect(await crowdfunding.withdrawn()).to.equal(true);
    });

    it("no permite retirar antes de la fecha límite", async function () {
      const { crowdfunding, alice } = await loadFixture(deployFixture);
      await crowdfunding.connect(alice).contribute({ value: GOAL });
      await expect(crowdfunding.withdraw()).to.be.revertedWithCustomError(crowdfunding, "CampaignNotEnded");
    });

    it("no permite retirar si no se alcanzó la meta", async function () {
      const { crowdfunding, alice } = await loadFixture(deployFixture);
      await crowdfunding.connect(alice).contribute({ value: ethers.parseEther("1") });
      await time.increase(DURATION);
      await expect(crowdfunding.withdraw()).to.be.revertedWithCustomError(crowdfunding, "GoalNotReached");
    });

    it("solo el owner puede retirar", async function () {
      const { crowdfunding, alice } = await loadFixture(deployFixture);
      await crowdfunding.connect(alice).contribute({ value: GOAL });
      await time.increase(DURATION);
      await expect(crowdfunding.connect(alice).withdraw()).to.be.revertedWithCustomError(crowdfunding, "NotOwner");
    });

    it("no permite retirar dos veces", async function () {
      const { crowdfunding, alice } = await loadFixture(deployFixture);
      await crowdfunding.connect(alice).contribute({ value: GOAL });
      await time.increase(DURATION);
      await crowdfunding.withdraw();
      await expect(crowdfunding.withdraw()).to.be.revertedWithCustomError(crowdfunding, "AlreadyWithdrawn");
    });
  });

  describe("refund", function () {
    it("devuelve el aporte si no se alcanzó la meta", async function () {
      const { crowdfunding, alice } = await loadFixture(deployFixture);
      const amount = ethers.parseEther("2");
      await crowdfunding.connect(alice).contribute({ value: amount });
      await time.increase(DURATION);

      await expect(crowdfunding.connect(alice).refund()).to.changeEtherBalances(
        [alice, crowdfunding],
        [amount, -amount]
      );
      expect(await crowdfunding.contributions(alice.address)).to.equal(0);
    });

    it("no devuelve dos veces", async function () {
      const { crowdfunding, alice } = await loadFixture(deployFixture);
      await crowdfunding.connect(alice).contribute({ value: ethers.parseEther("2") });
      await time.increase(DURATION);
      await crowdfunding.connect(alice).refund();
      await expect(crowdfunding.connect(alice).refund()).to.be.revertedWithCustomError(
        crowdfunding,
        "NothingToRefund"
      );
    });

    it("no devuelve si se alcanzó la meta", async function () {
      const { crowdfunding, alice } = await loadFixture(deployFixture);
      await crowdfunding.connect(alice).contribute({ value: GOAL });
      await time.increase(DURATION);
      await expect(crowdfunding.connect(alice).refund()).to.be.revertedWithCustomError(crowdfunding, "GoalReached");
    });

    it("no devuelve antes de la fecha límite", async function () {
      const { crowdfunding, alice } = await loadFixture(deployFixture);
      await crowdfunding.connect(alice).contribute({ value: ethers.parseEther("1") });
      await expect(crowdfunding.connect(alice).refund()).to.be.revertedWithCustomError(
        crowdfunding,
        "CampaignNotEnded"
      );
    });
  });

  describe("cancel", function () {
    it("el owner cancela antes de la fecha límite y emite evento", async function () {
      const { crowdfunding, owner } = await loadFixture(deployFixture);

      await expect(crowdfunding.cancel()).to.emit(crowdfunding, "Cancelled").withArgs(owner.address);
      expect(await crowdfunding.cancelled()).to.equal(true);
    });

    it("solo el owner puede cancelar", async function () {
      const { crowdfunding, alice } = await loadFixture(deployFixture);
      await expect(crowdfunding.connect(alice).cancel()).to.be.revertedWithCustomError(crowdfunding, "NotOwner");
    });

    it("no permite cancelar después de la fecha límite", async function () {
      const { crowdfunding } = await loadFixture(deployFixture);
      await time.increase(DURATION);
      await expect(crowdfunding.cancel()).to.be.revertedWithCustomError(crowdfunding, "CampaignEnded");
    });

    it("no permite cancelar dos veces", async function () {
      const { crowdfunding } = await loadFixture(deployFixture);
      await crowdfunding.cancel();
      await expect(crowdfunding.cancel()).to.be.revertedWithCustomError(crowdfunding, "CampaignCancelled");
    });

    it("rechaza aportes después de cancelar", async function () {
      const { crowdfunding, alice } = await loadFixture(deployFixture);
      await crowdfunding.cancel();
      await expect(
        crowdfunding.connect(alice).contribute({ value: ethers.parseEther("1") })
      ).to.be.revertedWithCustomError(crowdfunding, "CampaignCancelled");
    });

    it("permite reembolso inmediato sin esperar la fecha límite", async function () {
      const { crowdfunding, alice } = await loadFixture(deployFixture);
      const amount = ethers.parseEther("3");
      await crowdfunding.connect(alice).contribute({ value: amount });
      await crowdfunding.cancel();

      await expect(crowdfunding.connect(alice).refund()).to.changeEtherBalances(
        [alice, crowdfunding],
        [amount, -amount]
      );
    });

    it("permite reembolso aunque se haya alcanzado la meta", async function () {
      const { crowdfunding, alice } = await loadFixture(deployFixture);
      await crowdfunding.connect(alice).contribute({ value: GOAL });
      await crowdfunding.cancel();
      await time.increase(DURATION);

      await expect(crowdfunding.connect(alice).refund()).to.changeEtherBalances(
        [alice, crowdfunding],
        [GOAL, -GOAL]
      );
    });

    it("el owner no puede retirar una campaña cancelada", async function () {
      const { crowdfunding, alice } = await loadFixture(deployFixture);
      await crowdfunding.connect(alice).contribute({ value: GOAL });
      await crowdfunding.cancel();
      await time.increase(DURATION);
      await expect(crowdfunding.withdraw()).to.be.revertedWithCustomError(crowdfunding, "CampaignCancelled");
    });

    it("timeLeft devuelve 0 cuando la campaña fue cancelada", async function () {
      const { crowdfunding } = await loadFixture(deployFixture);
      await crowdfunding.cancel();
      expect(await crowdfunding.timeLeft()).to.equal(0);
    });
  });

  describe("timeLeft", function () {
    it("devuelve los segundos restantes mientras la campaña está activa", async function () {
      const { crowdfunding } = await loadFixture(deployFixture);
      await time.increase(1000);
      const deadline = await crowdfunding.deadline();
      const now = BigInt(await time.latest());
      expect(await crowdfunding.timeLeft()).to.equal(deadline - now);
    });

    it("devuelve 0 cuando la campaña terminó", async function () {
      const { crowdfunding } = await loadFixture(deployFixture);
      await time.increase(DURATION + 1);
      expect(await crowdfunding.timeLeft()).to.equal(0);
    });
  });
});
