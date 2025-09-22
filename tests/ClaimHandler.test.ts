import { describe, it, expect, beforeEach } from "vitest";
import { stringAsciiCV, uintCV } from "@stacks/transactions";

const ERR_UNAUTHORIZED = 1000;
const ERR_CLAIM_EXISTS = 4000;
const ERR_NOT_LOST = 4001;
const ERR_TIMEOUT = 4002;
const ERR_INVALID_TRACKING_ID = 4003;
const ERR_INVALID_PACKAGE_VALUE = 4020;
const ERR_INVALID_CONTRIB_AMOUNT = 102;
const ERR_INVALID_CONFIDENCE = 4010;
const ERR_MAX_CLAIMS_EXCEEDED = 4018;
const ERR_CLAIM_NOT_FOUND = 4006;
const ERR_CLAIM_ALREADY_APPROVED = 4011;
const ERR_INVALID_STATUS = 4007;
const ERR_INVALID_DISPUTE_REASON = 4013;
const ERR_DISPUTE_ALREADY_EXISTS = 4014;
const ERR_VOTE_ALREADY_CAST = 4016;
const ERR_INVALID_APPROVAL_THRESHOLD = 4017;
const ERR_INVALID_GRACE_PERIOD = 4019;

interface Claim {
  trackingId: string;
  claimant: string;
  filedAt: number;
  approved: boolean;
  payout: number;
  status: string;
  packageValue: number;
  premiumPaid: number;
  oracleStatus: string;
  oracleConfidence: number;
  disputeActive: boolean;
}

interface ClaimDispute {
  reason: string;
  votesFor: number;
  votesAgainst: number;
  resolved: boolean;
  resolutionTimestamp: number;
}

interface ClaimUpdate {
  updatedAt: number;
  updater: string;
  newStatus: string;
  previousStatus: string;
}

type ResultOk<T> = { ok: true; value: T };
type ResultErr = { ok: false; value: number };
type Result<T> = ResultOk<T> | ResultErr;

class ClaimHandlerMock {
  state: {
    nextClaimId: number;
    maxClaims: number;
    approvalThreshold: number;
    gracePeriod: number;
    oracleConfidenceMin: number;
    claims: Map<number, Claim>;
    claimsByTracking: Map<string, number>;
    claimDisputes: Map<number, ClaimDispute>;
    claimVotes: Map<string, boolean>;
    claimUpdates: Map<number, ClaimUpdate>;
  } = {
    nextClaimId: 0,
    maxClaims: 10000,
    approvalThreshold: 50,
    gracePeriod: 10,
    oracleConfidenceMin: 70,
    claims: new Map(),
    claimsByTracking: new Map(),
    claimDisputes: new Map(),
    claimVotes: new Map(),
    claimUpdates: new Map(),
  };
  blockHeight: number = 0;
  caller: string = "ST1TEST";
  contractSender: string = "ST1CONTRACT";
  events: Array<{ event: string; [key: string]: any }> = [];

  constructor() {
    this.reset();
  }

  reset() {
    this.state = {
      nextClaimId: 0,
      maxClaims: 10000,
      approvalThreshold: 50,
      gracePeriod: 10,
      oracleConfidenceMin: 70,
      claims: new Map(),
      claimsByTracking: new Map(),
      claimDisputes: new Map(),
      claimVotes: new Map(),
      claimUpdates: new Map(),
    };
    this.blockHeight = 0;
    this.caller = "ST1TEST";
    this.contractSender = "ST1CONTRACT";
    this.events = [];
  }

  setApprovalThreshold(newThreshold: number): Result<boolean> {
    if (this.caller !== this.contractSender) return { ok: false, value: ERR_UNAUTHORIZED };
    if (newThreshold <= 0 || newThreshold > 100) return { ok: false, value: ERR_INVALID_APPROVAL_THRESHOLD };
    this.state.approvalThreshold = newThreshold;
    return { ok: true, value: true };
  }

  setGracePeriod(newPeriod: number): Result<boolean> {
    if (this.caller !== this.contractSender) return { ok: false, value: ERR_UNAUTHORIZED };
    if (newPeriod <= 0 || newPeriod > 50) return { ok: false, value: ERR_INVALID_GRACE_PERIOD };
    this.state.gracePeriod = newPeriod;
    return { ok: true, value: true };
  }

  setOracleConfidenceMin(newMin: number): Result<boolean> {
    if (this.caller !== this.contractSender) return { ok: false, value: ERR_UNAUTHORIZED };
    if (newMin < 50) return { ok: false, value: ERR_INVALID_CONFIDENCE };
    this.state.oracleConfidenceMin = newMin;
    return { ok: true, value: true };
  }

  fileClaim(
    trackingId: string,
    packageValue: number,
    premiumPaid: number,
    oracleStatus: string,
    oracleConfidence: number
  ): Result<number> {
    const now = this.blockHeight;
    if (this.state.nextClaimId >= this.state.maxClaims) return { ok: false, value: ERR_MAX_CLAIMS_EXCEEDED };
    if (trackingId.length <= 0 || trackingId.length > 50) return { ok: false, value: ERR_INVALID_TRACKING_ID };
    if (packageValue <= 0) return { ok: false, value: ERR_INVALID_PACKAGE_VALUE };
    if (premiumPaid <= 0) return { ok: false, value: ERR_INVALID_CONTRIB_AMOUNT };
    if (oracleStatus !== "lost") return { ok: false, value: ERR_NOT_LOST };
    if (oracleConfidence < this.state.oracleConfidenceMin) return { ok: false, value: ERR_INVALID_CONFIDENCE };
    if (this.state.claimsByTracking.has(trackingId)) return { ok: false, value: ERR_CLAIM_EXISTS };

    const id = this.state.nextClaimId;
    const claim: Claim = {
      trackingId,
      claimant: this.caller,
      filedAt: now,
      approved: false,
      payout: packageValue,
      status: "filed",
      packageValue,
      premiumPaid,
      oracleStatus,
      oracleConfidence,
      disputeActive: false,
    };
    this.state.claims.set(id, claim);
    this.state.claimsByTracking.set(trackingId, id);
    this.state.nextClaimId++;
    this.events.push({ event: "claim-filed", id, trackingId });
    return { ok: true, value: id };
  }

  getClaim(id: number): Claim | undefined {
    return this.state.claims.get(id);
  }

  approveClaim(id: number): Result<boolean> {
    const claim = this.state.claims.get(id);
    if (!claim) return { ok: false, value: ERR_CLAIM_NOT_FOUND };
    if (this.caller !== this.contractSender) return { ok: false, value: ERR_UNAUTHORIZED };
    if (claim.approved) return { ok: false, value: ERR_CLAIM_ALREADY_APPROVED };
    if (claim.disputeActive) return { ok: false, value: ERR_INVALID_STATUS };

    const updated: Claim = { ...claim, approved: true, status: "approved" };
    this.state.claims.set(id, updated);
    this.state.claimUpdates.set(id, {
      updatedAt: this.blockHeight,
      updater: this.caller,
      newStatus: "approved",
      previousStatus: claim.status,
    });
    this.events.push({ event: "claim-approved", id });
    return { ok: true, value: true };
  }

  rejectClaim(id: number): Result<boolean> {
    const claim = this.state.claims.get(id);
    if (!claim) return { ok: false, value: ERR_CLAIM_NOT_FOUND };
    if (this.caller !== this.contractSender) return { ok: false, value: ERR_UNAUTHORIZED };
    if (claim.approved) return { ok: false, value: ERR_CLAIM_ALREADY_APPROVED };

    const updated: Claim = { ...claim, approved: false, status: "rejected" };
    this.state.claims.set(id, updated);
    this.state.claimUpdates.set(id, {
      updatedAt: this.blockHeight,
      updater: this.caller,
      newStatus: "rejected",
      previousStatus: claim.status,
    });
    this.events.push({ event: "claim-rejected", id });
    return { ok: true, value: true };
  }

  initiateDispute(id: number, reason: string): Result<boolean> {
    const claim = this.state.claims.get(id);
    if (!claim) return { ok: false, value: ERR_CLAIM_NOT_FOUND };
    if (claim.disputeActive) return { ok: false, value: ERR_DISPUTE_ALREADY_EXISTS };
    if (claim.approved) return { ok: false, value: ERR_CLAIM_ALREADY_APPROVED };
    if (reason.length <= 0 || reason.length > 200) return { ok: false, value: ERR_INVALID_DISPUTE_REASON };

    const updated: Claim = { ...claim, disputeActive: true, status: "disputed" };
    this.state.claims.set(id, updated);
    this.state.claimDisputes.set(id, {
      reason,
      votesFor: 0,
      votesAgainst: 0,
      resolved: false,
      resolutionTimestamp: 0,
    });
    this.state.claimUpdates.set(id, {
      updatedAt: this.blockHeight,
      updater: this.caller,
      newStatus: "disputed",
      previousStatus: claim.status,
    });
    this.events.push({ event: "dispute-initiated", id, reason });
    return { ok: true, value: true };
  }

  voteOnDispute(id: number, vote: boolean): Result<boolean> {
    const claim = this.state.claims.get(id);
    if (!claim) return { ok: false, value: ERR_CLAIM_NOT_FOUND };
    const dispute = this.state.claimDisputes.get(id);
    if (!dispute) return { ok: false, value: ERR_CLAIM_NOT_FOUND };
    if (!claim.disputeActive) return { ok: false, value: ERR_INVALID_STATUS };
    if (dispute.resolved) return { ok: false, value: ERR_INVALID_STATUS };
    const voteKey = `${id}-${this.caller}`;
    if (this.state.claimVotes.has(voteKey)) return { ok: false, value: ERR_VOTE_ALREADY_CAST };

    const newFor = vote ? dispute.votesFor + 1 : dispute.votesFor;
    const newAgainst = vote ? dispute.votesAgainst : dispute.votesAgainst + 1;
    this.state.claimDisputes.set(id, { ...dispute, votesFor: newFor, votesAgainst: newAgainst });
    this.state.claimVotes.set(voteKey, vote);
    this.events.push({ event: "dispute-vote", id, voter: this.caller, vote });
    return { ok: true, value: true };
  }

  resolveDispute(id: number): Result<boolean> {
    const claim = this.state.claims.get(id);
    if (!claim) return { ok: false, value: ERR_CLAIM_NOT_FOUND };
    const dispute = this.state.claimDisputes.get(id);
    if (!dispute) return { ok: false, value: ERR_CLAIM_NOT_FOUND };
    if (this.caller !== this.contractSender) return { ok: false, value: ERR_UNAUTHORIZED };
    if (!claim.disputeActive) return { ok: false, value: ERR_INVALID_STATUS };
    if (dispute.resolved) return { ok: false, value: ERR_INVALID_STATUS };

    const totalVotes = dispute.votesFor + dispute.votesAgainst;
    const forPercent = totalVotes > 0 ? (dispute.votesFor * 100) / totalVotes : 0;
    let outcome: string;
    let approved: boolean;
    let newStatus: string;
    if (forPercent >= this.state.approvalThreshold) {
      approved = false;
      newStatus = "rejected";
      outcome = "rejected";
    } else {
      approved = true;
      newStatus = "approved";
      outcome = "approved";
    }
    const updatedClaim: Claim = { ...claim, approved, status: newStatus, disputeActive: false };
    this.state.claims.set(id, updatedClaim);
    this.state.claimDisputes.set(id, { ...dispute, resolved: true, resolutionTimestamp: this.blockHeight });
    this.state.claimUpdates.set(id, {
      updatedAt: this.blockHeight,
      updater: this.caller,
      newStatus,
      previousStatus: claim.status,
    });
    this.events.push({ event: "dispute-resolved", id, outcome });
    return { ok: true, value: true };
  }

  withdrawClaim(id: number): Result<boolean> {
    const claim = this.state.claims.get(id);
    if (!claim) return { ok: false, value: ERR_CLAIM_NOT_FOUND };
    if (claim.claimant !== this.caller) return { ok: false, value: ERR_UNAUTHORIZED };
    if (claim.approved) return { ok: false, value: ERR_CLAIM_ALREADY_APPROVED };
    if (claim.disputeActive) return { ok: false, value: ERR_INVALID_STATUS };

    const updated: Claim = { ...claim, status: "withdrawn" };
    this.state.claims.set(id, updated);
    this.state.claimUpdates.set(id, {
      updatedAt: this.blockHeight,
      updater: this.caller,
      newStatus: "withdrawn",
      previousStatus: claim.status,
    });
    this.events.push({ event: "claim-withdrawn", id });
    return { ok: true, value: true };
  }

  getClaimCount(): Result<number> {
    return { ok: true, value: this.state.nextClaimId };
  }

  checkClaimExistence(trackingId: string): Result<boolean> {
    return { ok: true, value: this.state.claimsByTracking.has(trackingId) };
  }
}

describe("ClaimHandler", () => {
  let contract: ClaimHandlerMock;

  beforeEach(() => {
    contract = new ClaimHandlerMock();
    contract.reset();
  });

  it("files a claim successfully", () => {
    const result = contract.fileClaim("TRACK123", 1000, 100, "lost", 80);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(0);

    const claim = contract.getClaim(0);
    expect(claim?.trackingId).toBe("TRACK123");
    expect(claim?.claimant).toBe("ST1TEST");
    expect(claim?.approved).toBe(false);
    expect(claim?.payout).toBe(1000);
    expect(claim?.status).toBe("filed");
    expect(claim?.packageValue).toBe(1000);
    expect(claim?.premiumPaid).toBe(100);
    expect(claim?.oracleStatus).toBe("lost");
    expect(claim?.oracleConfidence).toBe(80);
    expect(claim?.disputeActive).toBe(false);
    expect(contract.events).toEqual([{ event: "claim-filed", id: 0, trackingId: "TRACK123" }]);
  });

  it("rejects duplicate claims", () => {
    contract.fileClaim("TRACK123", 1000, 100, "lost", 80);
    const result = contract.fileClaim("TRACK123", 2000, 200, "lost", 90);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_CLAIM_EXISTS);
  });

  it("rejects invalid tracking id", () => {
    const result = contract.fileClaim("", 1000, 100, "lost", 80);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_TRACKING_ID);
  });

  it("rejects invalid oracle status", () => {
    const result = contract.fileClaim("TRACK123", 1000, 100, "delivered", 80);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_NOT_LOST);
  });

  it("rejects low oracle confidence", () => {
    const result = contract.fileClaim("TRACK123", 1000, 100, "lost", 60);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_CONFIDENCE);
  });

  it("approves a claim successfully", () => {
    contract.fileClaim("TRACK123", 1000, 100, "lost", 80);
    contract.caller = contract.contractSender;
    const result = contract.approveClaim(0);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);

    const claim = contract.getClaim(0);
    expect(claim?.approved).toBe(true);
    expect(claim?.status).toBe("approved");
    const update = contract.state.claimUpdates.get(0);
    expect(update?.newStatus).toBe("approved");
    expect(update?.previousStatus).toBe("filed");
    expect(contract.events).toContainEqual({ event: "claim-approved", id: 0 });
  });

  it("rejects approval by unauthorized caller", () => {
    contract.fileClaim("TRACK123", 1000, 100, "lost", 80);
    const result = contract.approveClaim(0);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_UNAUTHORIZED);
  });

  it("rejects approval of already approved claim", () => {
    contract.fileClaim("TRACK123", 1000, 100, "lost", 80);
    contract.caller = contract.contractSender;
    contract.approveClaim(0);
    const result = contract.approveClaim(0);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_CLAIM_ALREADY_APPROVED);
  });

  it("rejects claim for non-existent id", () => {
    contract.caller = contract.contractSender;
    const result = contract.approveClaim(99);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_CLAIM_NOT_FOUND);
  });

  it("initiates dispute successfully", () => {
    contract.fileClaim("TRACK123", 1000, 100, "lost", 80);
    const result = contract.initiateDispute(0, "Invalid oracle data");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);

    const claim = contract.getClaim(0);
    expect(claim?.disputeActive).toBe(true);
    expect(claim?.status).toBe("disputed");
    const dispute = contract.state.claimDisputes.get(0);
    expect(dispute?.reason).toBe("Invalid oracle data");
    expect(dispute?.votesFor).toBe(0);
    expect(dispute?.votesAgainst).toBe(0);
    expect(dispute?.resolved).toBe(false);
    expect(contract.events).toContainEqual({ event: "dispute-initiated", id: 0, reason: "Invalid oracle data" });
  });

  it("rejects dispute for approved claim", () => {
    contract.fileClaim("TRACK123", 1000, 100, "lost", 80);
    contract.caller = contract.contractSender;
    contract.approveClaim(0);
    const result = contract.initiateDispute(0, "Invalid oracle data");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_CLAIM_ALREADY_APPROVED);
  });

  it("votes on dispute successfully", () => {
    contract.fileClaim("TRACK123", 1000, 100, "lost", 80);
    contract.initiateDispute(0, "Invalid oracle data");
    const result = contract.voteOnDispute(0, true);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);

    const dispute = contract.state.claimDisputes.get(0);
    expect(dispute?.votesFor).toBe(1);
    expect(dispute?.votesAgainst).toBe(0);
    expect(contract.events).toContainEqual({ event: "dispute-vote", id: 0, voter: "ST1TEST", vote: true });
  });

  it("rejects duplicate vote", () => {
    contract.fileClaim("TRACK123", 1000, 100, "lost", 80);
    contract.initiateDispute(0, "Invalid oracle data");
    contract.voteOnDispute(0, true);
    const result = contract.voteOnDispute(0, false);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_VOTE_ALREADY_CAST);
  });

  it("resolves dispute successfully - rejected", () => {
    contract.fileClaim("TRACK123", 1000, 100, "lost", 80);
    contract.initiateDispute(0, "Invalid oracle data");
    contract.voteOnDispute(0, true);
    contract.caller = contract.contractSender;
    const result = contract.resolveDispute(0);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);

    const claim = contract.getClaim(0);
    expect(claim?.approved).toBe(false);
    expect(claim?.status).toBe("rejected");
    expect(claim?.disputeActive).toBe(false);
    const dispute = contract.state.claimDisputes.get(0);
    expect(dispute?.resolved).toBe(true);
    expect(contract.events).toContainEqual({ event: "dispute-resolved", id: 0, outcome: "rejected" });
  });

  it("resolves dispute successfully - approved", () => {
    contract.fileClaim("TRACK123", 1000, 100, "lost", 80);
    contract.initiateDispute(0, "Invalid oracle data");
    contract.voteOnDispute(0, false);
    contract.caller = contract.contractSender;
    const result = contract.resolveDispute(0);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);

    const claim = contract.getClaim(0);
    expect(claim?.approved).toBe(true);
    expect(claim?.status).toBe("approved");
    expect(claim?.disputeActive).toBe(false);
    const dispute = contract.state.claimDisputes.get(0);
    expect(dispute?.resolved).toBe(true);
    expect(contract.events).toContainEqual({ event: "dispute-resolved", id: 0, outcome: "approved" });
  });

  it("withdraws claim successfully", () => {
    contract.fileClaim("TRACK123", 1000, 100, "lost", 80);
    const result = contract.withdrawClaim(0);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);

    const claim = contract.getClaim(0);
    expect(claim?.status).toBe("withdrawn");
    const update = contract.state.claimUpdates.get(0);
    expect(update?.newStatus).toBe("withdrawn");
    expect(update?.previousStatus).toBe("filed");
    expect(contract.events).toContainEqual({ event: "claim-withdrawn", id: 0 });
  });

  it("rejects withdrawal by non-claimant", () => {
    contract.fileClaim("TRACK123", 1000, 100, "lost", 80);
    contract.caller = "ST2FAKE";
    const result = contract.withdrawClaim(0);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_UNAUTHORIZED);
  });

  it("sets approval threshold successfully", () => {
    contract.caller = contract.contractSender;
    const result = contract.setApprovalThreshold(60);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.state.approvalThreshold).toBe(60);
  });

  it("rejects invalid approval threshold", () => {
    contract.caller = contract.contractSender;
    const result = contract.setApprovalThreshold(101);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_APPROVAL_THRESHOLD);
  });

  it("returns correct claim count", () => {
    contract.fileClaim("TRACK123", 1000, 100, "lost", 80);
    contract.fileClaim("TRACK456", 2000, 200, "lost", 90);
    const result = contract.getClaimCount();
    expect(result.ok).toBe(true);
    expect(result.value).toBe(2);
  });

  it("checks claim existence correctly", () => {
    contract.fileClaim("TRACK123", 1000, 100, "lost", 80);
    const result = contract.checkClaimExistence("TRACK123");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const result2 = contract.checkClaimExistence("NONEXIST");
    expect(result2.ok).toBe(true);
    expect(result2.value).toBe(false);
  });

  it("parses claim parameters with Clarity types", () => {
    const trackingId = stringAsciiCV("TRACK123");
    const packageValue = uintCV(1000);
    expect(trackingId.value).toBe("TRACK123");
    expect(packageValue.value).toEqual(BigInt(1000));
  });

  it("rejects claim filing with max claims exceeded", () => {
    contract.state.maxClaims = 1;
    contract.fileClaim("TRACK123", 1000, 100, "lost", 80);
    const result = contract.fileClaim("TRACK456", 2000, 200, "lost", 90);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_MAX_CLAIMS_EXCEEDED);
  });
});