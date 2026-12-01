// TypeScript tests: how the backend/frontend experience the contract (events, custom errors, the status machine).
import { expect } from "chai";
import { network } from "hardhat";

const { ethers, networkHelpers } = await network.create();

describe("LostAndFound", function () {
  async function deployFixture() {
    const [owner, finder, other] = await ethers.getSigners();
    const lnf = await ethers.deployContract("LostAndFound");
    const now = await networkHelpers.time.latest();
    const deadline = now + 3600; // 1 hour from now
    return { lnf, owner, finder, other, now, deadline };
  }

  async function postedFixture() {
    const base = await deployFixture();
    const { lnf, owner, deadline } = base;
    await lnf.connect(owner).postItem("Black backpack near library", deadline, { value: 1_000_000_000_000_000n }); // 0.001 ETH
    return base;
  }

  async function claimedFixture() {
    const base = await postedFixture();
    const { lnf, finder } = base;
    await lnf.connect(finder).claimItem(1, "Found it by the cafeteria");
    return base;
  }

  // ---------------------------------------------------------------- postItem

  it("posts an item and emits ItemPosted with everything the indexer needs", async function () {
    const { lnf, owner, deadline } = await networkHelpers.loadFixture(deployFixture);
    await expect(lnf.connect(owner).postItem("Blue water bottle", deadline, { value: 500n }))
      .to.emit(lnf, "ItemPosted")
      .withArgs(1n, owner.address, "Blue water bottle", 500n, BigInt(deadline));
    const item = await lnf.items(1);
    expect(item.owner).to.equal(owner.address);
    expect(item.bounty).to.equal(500n);
    expect(item.status).to.equal(0n); // Open
  });

  it("holds the bounty in the contract after posting", async function () {
    const { lnf, owner, deadline } = await networkHelpers.loadFixture(deployFixture);
    await expect(lnf.connect(owner).postItem("Keys", deadline, { value: 1000n })).to.changeEtherBalances(
      ethers,
      [owner, lnf],
      [-1000n, 1000n],
    );
  });

  it("rejects posting with a zero bounty", async function () {
    const { lnf, owner, deadline } = await networkHelpers.loadFixture(deployFixture);
    await expect(lnf.connect(owner).postItem("Phone", deadline, { value: 0n })).to.be.revertedWithCustomError(lnf, "ZeroBounty");
  });

  it("increments item ids across multiple posts", async function () {
    const { lnf, owner, deadline } = await networkHelpers.loadFixture(deployFixture);
    await lnf.connect(owner).postItem("First", deadline, { value: 1n });
    await expect(lnf.connect(owner).postItem("Second", deadline, { value: 1n }))
      .to.emit(lnf, "ItemPosted")
      .withArgs(2n, owner.address, "Second", 1n, BigInt(deadline));
  });

  // ---------------------------------------------------------------- claimItem

  it("lets a finder claim an open item", async function () {
    const { lnf, finder } = await networkHelpers.loadFixture(postedFixture);
    await expect(lnf.connect(finder).claimItem(1, "Seen near gate 3"))
      .to.emit(lnf, "ItemClaimed")
      .withArgs(1n, finder.address, "Seen near gate 3");
    const item = await lnf.items(1);
    expect(item.finder).to.equal(finder.address);
    expect(item.status).to.equal(1n); // Claimed
  });

  it("rejects the owner trying to claim their own item", async function () {
    const { lnf, owner } = await networkHelpers.loadFixture(postedFixture);
    await expect(lnf.connect(owner).claimItem(1, "it's mine")).to.be.revertedWithCustomError(lnf, "OwnerCannotClaim").withArgs(1n);
  });

  it("rejects claiming an item that was already claimed", async function () {
    const { lnf, other } = await networkHelpers.loadFixture(claimedFixture);
    await expect(lnf.connect(other).claimItem(1, "me too")).to.be.revertedWithCustomError(lnf, "ItemNotOpen").withArgs(1n);
  });

  it("rejects claiming an item that does not exist", async function () {
    const { lnf, finder } = await networkHelpers.loadFixture(deployFixture);
    await expect(lnf.connect(finder).claimItem(99, "ghost")).to.be.revertedWithCustomError(lnf, "ItemNotFound").withArgs(99n);
  });

  // ---------------------------------------------------------------- approveClaim

  it("lets the owner approve a claim, paying the finder and emitting ClaimApproved", async function () {
    const { lnf, owner, finder } = await networkHelpers.loadFixture(claimedFixture);
    await expect(lnf.connect(owner).approveClaim(1)).to.emit(lnf, "ClaimApproved").withArgs(1n, finder.address, 1_000_000_000_000_000n);
    const item = await lnf.items(1);
    expect(item.status).to.equal(2n); // Approved
    expect(item.bounty).to.equal(0n);
  });

  it("moves the bounty from the contract to the finder on approval", async function () {
    const { lnf, owner, finder } = await networkHelpers.loadFixture(claimedFixture);
    await expect(lnf.connect(owner).approveClaim(1)).to.changeEtherBalances(ethers, [lnf, finder], [-1_000_000_000_000_000n, 1_000_000_000_000_000n]);
  });

  it("rejects approval from anyone but the owner", async function () {
    const { lnf, other } = await networkHelpers.loadFixture(claimedFixture);
    await expect(lnf.connect(other).approveClaim(1)).to.be.revertedWithCustomError(lnf, "NotOwner").withArgs(1n);
  });

  it("rejects approving an item that hasn't been claimed yet", async function () {
    const { lnf, owner } = await networkHelpers.loadFixture(postedFixture);
    await expect(lnf.connect(owner).approveClaim(1)).to.be.revertedWithCustomError(lnf, "ItemNotClaimed").withArgs(1n);
  });

  // ---------------------------------------------------------------- cancelAndRefund

  it("rejects cancelling before the deadline", async function () {
    const { lnf, owner } = await networkHelpers.loadFixture(postedFixture);
    await expect(lnf.connect(owner).cancelAndRefund(1)).to.be.revertedWithCustomError(lnf, "DeadlineNotReached");
  });

  it("lets the owner cancel and refund after the deadline if still unclaimed", async function () {
    const { lnf, owner } = await networkHelpers.loadFixture(postedFixture);
    await networkHelpers.time.increase(3601);
    await expect(lnf.connect(owner).cancelAndRefund(1)).to.emit(lnf, "ItemCancelled").withArgs(1n, 1_000_000_000_000_000n);
    const item = await lnf.items(1);
    expect(item.status).to.equal(3n); // Cancelled
  });

  it("refunds the owner's bounty on cancellation", async function () {
    const { lnf, owner } = await networkHelpers.loadFixture(postedFixture);
    await networkHelpers.time.increase(3601);
    await expect(lnf.connect(owner).cancelAndRefund(1)).to.changeEtherBalances(ethers, [lnf, owner], [-1_000_000_000_000_000n, 1_000_000_000_000_000n]);
  });

  it("rejects cancellation from anyone but the owner", async function () {
    const { lnf, other } = await networkHelpers.loadFixture(postedFixture);
    await networkHelpers.time.increase(3601);
    await expect(lnf.connect(other).cancelAndRefund(1)).to.be.revertedWithCustomError(lnf, "NotOwner").withArgs(1n);
  });

  it("rejects cancelling an item that was already claimed, even past the deadline", async function () {
    const { lnf, owner } = await networkHelpers.loadFixture(claimedFixture);
    await networkHelpers.time.increase(3601);
    await expect(lnf.connect(owner).cancelAndRefund(1)).to.be.revertedWithCustomError(lnf, "ItemNotOpen").withArgs(1n);
  });
});
