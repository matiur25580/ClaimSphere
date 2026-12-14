import mongoose, {Types} from "mongoose";
import {afterAll,beforeAll,beforeEach,describe,expect,it} from "vitest";
import {User} from "../models/user.model.js";
import {Organization} from "../models/organization.model.js";
import {Membership} from "../models/membership.model.js";
import {Claim} from "../models/claim.model.js";
import {ClaimEvent} from "../models/claim-event.model.js";
import {PolicyEvent} from "../models/policy-event.model.js";
import {Policy} from "../models/policy.model.js";
import {addClaimEvidence,createClaim,createPolicy,getClaim,listPolicyEvents,reviewClaimEvidence,settleClaim,transitionClaim} from "./claims.service.js";

const adminId=new Types.ObjectId();
const policyholderId=new Types.ObjectId();
const organizationId=new Types.ObjectId();

beforeAll(async()=>{
 process.env.NODE_ENV="test";
 process.env.MONGODB_URI="mongodb://127.0.0.1:27017/claimsphere_claims_integration?replicaSet=rs0";
 await mongoose.connect(process.env.MONGODB_URI);
 await Promise.all(Object.values(mongoose.connection.models).map(model=>model.init()));
});
beforeEach(async()=>{
 await Promise.all(Object.values(mongoose.connection.collections).map(collection=>collection.deleteMany({})));
 await User.create([
  {_id:adminId,email:"admin.claims@example.com",passwordHash:"test-hash",firstName:"Avery",lastName:"Admin"},
  {_id:policyholderId,email:"holder.claims@example.com",passwordHash:"test-hash",firstName:"Taylor",lastName:"Holder"}
 ]);
 await Organization.create({_id:organizationId,name:"Historical Cover Assurance",slug:"historical-cover-assurance",createdBy:adminId});
 await Membership.create([
  {userId:adminId,organizationId,role:"organization_admin",status:"active"},
  {userId:policyholderId,organizationId,role:"policyholder",status:"active"}
 ]);
});
afterAll(async()=>{await mongoose.disconnect();});

const historicalPolicyInput={
 policyNumber:"HIST-2024-001",
 policyholderUserId:String(policyholderId),
 productLine:"auto" as const,
 insuredItem:"2019 passenger vehicle",
 coverageSummary:"Comprehensive vehicle coverage for collision and theft.",
 coverageLimitMinor:500000,
 deductibleMinor:50000,
 currency:"USD",
 effectiveAt:"2024-01-01T00:00:00.000Z",
 expiresAt:"2024-12-31T23:59:59.000Z"
};

describe("claims service integration",()=>{
 it("creates a historical policy as expired and accepts a loss from its covered term",async()=>{
  const policy=await createPolicy(String(organizationId),String(adminId),historicalPolicyInput);
  expect(policy.status).toBe("expired");
  expect(await PolicyEvent.countDocuments({organizationId,policyId:policy._id,action:"policy_created",toStatus:"expired"})).toBe(1);
  const result=await createClaim(String(organizationId),String(policyholderId),"policyholder",{
   policyId:String(policy._id),
   lossDate:"2024-08-15T12:00:00.000Z",
   lossType:"collision",
   lossDescription:"A collision caused damage to the insured passenger vehicle.",
   estimatedLossMinor:200000,
   severity:"medium"
  });
  expect(result.claim.status).toBe("submitted");
  expect(result.claim.policyholderUserId.toString()).toBe(String(policyholderId));
  const submissionActor=result.events[0]?.actorId as unknown as Record<string,unknown>;
  expect(submissionActor).toHaveProperty("firstName","Taylor");
  expect(submissionActor).not.toHaveProperty("email");
  expect(await Claim.countDocuments({organizationId,policyId:policy._id})).toBe(1);
  expect(await ClaimEvent.countDocuments({organizationId,claimId:result.claim._id,action:"claim_submitted"})).toBe(1);
 });
 it("returns policy lifecycle history only to users authorized for that tenant policy",async()=>{
  const policy=await createPolicy(String(organizationId),String(adminId),historicalPolicyInput);
  const ownHistory=await listPolicyEvents(String(organizationId),String(policyholderId),"policyholder",String(policy._id),{page:1,limit:10});
  expect(ownHistory.events).toHaveLength(1);
  expect(ownHistory.events[0]?.action).toBe("policy_created");
  const otherOrganizationId=new Types.ObjectId();
  const otherPolicyholderId=new Types.ObjectId();
  await User.create({_id:otherPolicyholderId,email:"other.holder@example.com",passwordHash:"test-hash",firstName:"Morgan",lastName:"Holder"});
  await Membership.create({userId:otherPolicyholderId,organizationId,role:"policyholder",status:"active"});
  await Organization.create({_id:otherOrganizationId,name:"Other Claims Tenant",slug:"other-claims-tenant",createdBy:adminId});
  await expect(listPolicyEvents(String(organizationId),String(otherPolicyholderId),"policyholder",String(policy._id),{page:1,limit:10}))
   .rejects.toMatchObject({status:404,code:"POLICY_NOT_FOUND"});
  await expect(listPolicyEvents(String(otherOrganizationId),String(adminId),"organization_admin",String(policy._id),{page:1,limit:10}))
   .rejects.toMatchObject({status:404,code:"POLICY_NOT_FOUND"});
 });
 it("records policy activation in the same transaction as the lifecycle change",async()=>{
  const now=new Date();
  const policy=await Policy.create({
   organizationId,policyNumber:"ACTIVATE-001",policyholderUserId:policyholderId,
   productLine:"auto",insuredItem:"2019 passenger vehicle",
   coverageSummary:"Active coverage prepared for a lifecycle activation test.",
   coverageLimitMinor:500000,deductibleMinor:50000,currency:"USD",
   effectiveAt:new Date(now.getTime()-60_000),expiresAt:new Date(now.getTime()+86_400_000),
   status:"draft",createdBy:adminId,updatedBy:adminId
  });
  const {activatePolicy}=await import("./claims.service.js");
  const activated=await activatePolicy(String(organizationId),String(adminId),String(policy._id));
  expect(activated).toBeTruthy();
   expect((await Policy.findById(policy._id))?.status).toBe("active");
  expect(await PolicyEvent.countDocuments({
   organizationId,policyId:policy._id,action:"policy_activated",fromStatus:"draft",toStatus:"active"
  })).toBe(1);
 });
 it("prevents mutation of persisted policy audit-event fields",async()=>{
  const policy=await createPolicy(String(organizationId),String(adminId),historicalPolicyInput);
  const event=await PolicyEvent.findOne({organizationId,policyId:policy._id,action:"policy_created"});
  expect(event).toBeTruthy();
  await PolicyEvent.updateOne({_id:event?._id},{$set:{action:"tampered",actorId:policyholderId,organizationId:policyholderId}});
  const persisted=await PolicyEvent.findById(event?._id).lean();
  expect(persisted?.action).toBe("policy_created");
  expect(String(persisted?.actorId)).toBe(String(adminId));
  expect(String(persisted?.organizationId)).toBe(String(organizationId));
 });
 it("rejects a loss outside a historical policy term",async()=>{
  const policy=await createPolicy(String(organizationId),String(adminId),historicalPolicyInput);
  await expect(createClaim(String(organizationId),String(policyholderId),"policyholder",{
   policyId:String(policy._id),
   lossDate:"2025-01-01T12:00:00.000Z",
   lossType:"collision",
   lossDescription:"A collision occurred after the policy coverage period ended.",
   estimatedLossMinor:200000,
   severity:"medium"
  })).rejects.toMatchObject({status:409,code:"POLICY_NOT_IN_FORCE"});
 });
 it("prevents evidence submitters from reviewing their own uploads",async()=>{
  const adjusterId=new Types.ObjectId();
  const reviewerId=new Types.ObjectId();
  await User.create([
   {_id:adjusterId,email:"adjuster.claims@example.com",passwordHash:"test-hash",firstName:"Jordan",lastName:"Adjuster"},
   {_id:reviewerId,email:"reviewer.claims@example.com",passwordHash:"test-hash",firstName:"Casey",lastName:"Reviewer"}
  ]);
  await Membership.create([
   {userId:adjusterId,organizationId,role:"claims_adjuster",status:"active"},
   {userId:reviewerId,organizationId,role:"claims_adjuster",status:"active"}
  ]);
  const policy=await createPolicy(String(organizationId),String(adminId),historicalPolicyInput);
  const result=await createClaim(String(organizationId),String(policyholderId),"policyholder",{
   policyId:String(policy._id),lossDate:"2024-08-15T12:00:00.000Z",lossType:"collision",
   lossDescription:"A collision caused damage to the insured passenger vehicle.",
   estimatedLossMinor:200000,severity:"medium"
  });
  const evidence=await addClaimEvidence(String(organizationId),String(adjusterId),"claims_adjuster",String(result.claim._id),{
   fileName:"repair-estimate.pdf",mimeType:"application/pdf",sizeBytes:1024,
   sha256:"a".repeat(64),storageRef:"claim_evidence_001",category:"repair_estimate"
  });
  expect(evidence).not.toHaveProperty("storageRef");
  await expect(reviewClaimEvidence(String(organizationId),String(adjusterId),"claims_adjuster",String(result.claim._id),String(evidence?._id),"accepted","")).rejects.toMatchObject({
   status:403,code:"SELF_EVIDENCE_REVIEW_BLOCKED"
  });
  const reviewed=await reviewClaimEvidence(String(organizationId),String(reviewerId),"claims_adjuster",String(result.claim._id),String(evidence?._id),"accepted","");
  expect(reviewed?.status).toBe("accepted");
  expect(reviewed).not.toHaveProperty("storageRef");
  expect(String(reviewed?.reviewedBy)).toBe(String(reviewerId));
  await expect(reviewClaimEvidence(String(organizationId),String(reviewerId),"claims_adjuster",String(result.claim._id),String(evidence?._id),"rejected","Changed decision"))
   .rejects.toMatchObject({status:409,code:"EVIDENCE_ALREADY_REVIEWED"});
  expect(await ClaimEvent.countDocuments({organizationId,claimId:result.claim._id,action:"claim_evidence_reviewed"})).toBe(1);
 });
 it("keeps private evidence storage references out of claim detail and enforces policyholder ownership",async()=>{
  const policy=await createPolicy(String(organizationId),String(adminId),historicalPolicyInput);
  const result=await createClaim(String(organizationId),String(policyholderId),"policyholder",{
   policyId:String(policy._id),lossDate:"2024-08-15T12:00:00.000Z",lossType:"collision",
   lossDescription:"A collision caused damage to the insured passenger vehicle.",
   estimatedLossMinor:200000,severity:"medium"
  });
  await addClaimEvidence(String(organizationId),String(policyholderId),"policyholder",String(result.claim._id),{
   fileName:"repair-estimate.pdf",mimeType:"application/pdf",sizeBytes:1024,
   sha256:"b".repeat(64),storageRef:"private_storage_ref_002",category:"repair_estimate"
  });
  const detail=await getClaim(String(organizationId),String(result.claim._id),String(policyholderId),"policyholder");
  expect(detail.evidence).toHaveLength(1);
  expect(detail.evidence[0]).not.toHaveProperty("storageRef");
  expect(detail.evidence[0]).not.toHaveProperty("reviewNote");
  expect(detail.events.every(event=>!Object.prototype.hasOwnProperty.call(event,"metadata"))).toBe(true);
  const otherPolicyholderId=new Types.ObjectId();
  await User.create({_id:otherPolicyholderId,email:"unrelated.holder@example.com",passwordHash:"test-hash",firstName:"Riley",lastName:"Holder"});
  await Membership.create({userId:otherPolicyholderId,organizationId,role:"policyholder",status:"active"});
  await expect(getClaim(String(organizationId),String(result.claim._id),String(otherPolicyholderId),"policyholder"))
   .rejects.toMatchObject({status:404,code:"CLAIM_NOT_FOUND"});
  const otherOrganizationId=new Types.ObjectId();
  await Organization.create({_id:otherOrganizationId,name:"Separate Claim Tenant",slug:"separate-claim-tenant",createdBy:adminId});
  await expect(getClaim(String(otherOrganizationId),String(result.claim._id),String(adminId),"organization_admin"))
   .rejects.toMatchObject({status:404,code:"CLAIM_NOT_FOUND"});
 });
 it("blocks evidence review when the reviewer's membership has been suspended",async()=>{
  const reviewerId=new Types.ObjectId();
  await User.create({_id:reviewerId,email:"suspended.reviewer@example.com",passwordHash:"test-hash",firstName:"Sam",lastName:"Reviewer"});
  await Membership.create({userId:reviewerId,organizationId,role:"claims_adjuster",status:"active"});
  const policy=await createPolicy(String(organizationId),String(adminId),historicalPolicyInput);
  const result=await createClaim(String(organizationId),String(policyholderId),"policyholder",{
   policyId:String(policy._id),lossDate:"2024-08-15T12:00:00.000Z",lossType:"collision",
   lossDescription:"A collision caused damage to the insured passenger vehicle.",
   estimatedLossMinor:200000,severity:"medium"
  });
  const evidence=await addClaimEvidence(String(organizationId),String(policyholderId),"policyholder",String(result.claim._id),{
   fileName:"repair-estimate.pdf",mimeType:"application/pdf",sizeBytes:1024,
   sha256:"c".repeat(64),storageRef:"suspended_reviewer_01",category:"repair_estimate"
  });
  await Membership.updateOne({userId:reviewerId,organizationId},{$set:{status:"suspended"}});
  await expect(reviewClaimEvidence(String(organizationId),String(reviewerId),"claims_adjuster",String(result.claim._id),String(evidence?._id),"accepted",""))
   .rejects.toMatchObject({status:403,code:"ACTIVE_REVIEWER_MEMBERSHIP_REQUIRED"});
  expect((await ClaimEvent.countDocuments({organizationId,claimId:result.claim._id,action:"claim_evidence_reviewed"}))).toBe(0);
 });
 it("revalidates active membership before a claim approval decision",async()=>{
  const policy=await createPolicy(String(organizationId),String(adminId),historicalPolicyInput);
  const result=await createClaim(String(organizationId),String(policyholderId),"policyholder",{
   policyId:String(policy._id),lossDate:"2024-08-15T12:00:00.000Z",lossType:"collision",
   lossDescription:"A collision caused damage to the insured passenger vehicle.",
   estimatedLossMinor:200000,severity:"medium"
  });
  await transitionClaim(String(organizationId),String(adminId),"organization_admin",String(result.claim._id),"triage");
  await transitionClaim(String(organizationId),String(adminId),"organization_admin",String(result.claim._id),"under_review");
  await Membership.updateOne({userId:adminId,organizationId},{$set:{status:"revoked"}});
  await expect(transitionClaim(String(organizationId),String(adminId),"organization_admin",String(result.claim._id),"approved","Approved after claim review."))
   .rejects.toMatchObject({status:403,code:"ACTIVE_REVIEWER_MEMBERSHIP_REQUIRED"});
  expect((await Claim.findById(result.claim._id))?.status).toBe("under_review");
  expect(await ClaimEvent.countDocuments({organizationId,claimId:result.claim._id,action:"claim_status_changed",toStatus:"approved"})).toBe(0);
 });
 it("caps settlement by estimated loss, preserves the approval decision and records settlement rationale",async()=>{
  const policy=await createPolicy(String(organizationId),String(adminId),historicalPolicyInput);
  const result=await createClaim(String(organizationId),String(policyholderId),"policyholder",{
   policyId:String(policy._id),lossDate:"2024-08-15T12:00:00.000Z",lossType:"collision",
   lossDescription:"A collision caused damage to the insured passenger vehicle.",
   estimatedLossMinor:200000,severity:"medium"
  });
  await transitionClaim(String(organizationId),String(adminId),"organization_admin",String(result.claim._id),"triage");
  await transitionClaim(String(organizationId),String(adminId),"organization_admin",String(result.claim._id),"under_review");
  const approved=await transitionClaim(String(organizationId),String(adminId),"organization_admin",String(result.claim._id),"approved","Approved after claim review.");
  expect(approved.claim.decision).toBe("Approved after claim review.");
  await expect(settleClaim(String(organizationId),String(adminId),"organization_admin",String(result.claim._id),150001,"Settlement approved after review."))
   .rejects.toMatchObject({status:400,code:"SETTLEMENT_LIMIT_EXCEEDED"});
  const settled=await settleClaim(String(organizationId),String(adminId),"organization_admin",String(result.claim._id),150000,"Final settlement authorized.");
  expect(settled.claim.status).toBe("settled");
  expect(settled.claim.settlementAmountMinor).toBe(150000);
  expect(settled.claim.decision).toBe("Approved after claim review.");
  expect(settled.claim.settlementNote).toBe("Final settlement authorized.");
  expect(await ClaimEvent.countDocuments({organizationId,claimId:result.claim._id,action:"claim_settled",toStatus:"settled"})).toBe(1);
 });
 it("allows only one concurrent claim status transition and appends one event",async()=>{
  const policy=await createPolicy(String(organizationId),String(adminId),historicalPolicyInput);
  const result=await createClaim(String(organizationId),String(policyholderId),"policyholder",{
   policyId:String(policy._id),lossDate:"2024-08-15T12:00:00.000Z",lossType:"collision",
   lossDescription:"A collision caused damage to the insured passenger vehicle.",
   estimatedLossMinor:200000,severity:"medium"
  });
  const attempts=await Promise.allSettled([
   transitionClaim(String(organizationId),String(adminId),"organization_admin",String(result.claim._id),"triage"),
   transitionClaim(String(organizationId),String(adminId),"organization_admin",String(result.claim._id),"triage")
  ]);
  expect(attempts.filter(item=>item.status==="fulfilled")).toHaveLength(1);
  expect(await Claim.countDocuments({_id:result.claim._id,organizationId,status:"triage"})).toBe(1);
  expect(await ClaimEvent.countDocuments({organizationId,claimId:result.claim._id,action:"claim_status_changed",toStatus:"triage"})).toBe(1);
 });
 it("blocks settlement after the finance reviewer's membership is revoked",async()=>{
  const policy=await createPolicy(String(organizationId),String(adminId),historicalPolicyInput);
  const result=await createClaim(String(organizationId),String(policyholderId),"policyholder",{
   policyId:String(policy._id),lossDate:"2024-08-15T12:00:00.000Z",lossType:"collision",
   lossDescription:"A collision caused damage to the insured passenger vehicle.",
   estimatedLossMinor:200000,severity:"medium"
  });
  await transitionClaim(String(organizationId),String(adminId),"organization_admin",String(result.claim._id),"triage");
  await transitionClaim(String(organizationId),String(adminId),"organization_admin",String(result.claim._id),"under_review");
  await transitionClaim(String(organizationId),String(adminId),"organization_admin",String(result.claim._id),"approved","Approved after claim review.");
  await Membership.updateOne({userId:adminId,organizationId},{$set:{status:"revoked"}});
  await expect(settleClaim(String(organizationId),String(adminId),"organization_admin",String(result.claim._id),150000,"Final settlement authorized."))
   .rejects.toMatchObject({status:403,code:"ACTIVE_REVIEWER_MEMBERSHIP_REQUIRED"});
  expect((await Claim.findById(result.claim._id))?.status).toBe("approved");
  expect(await ClaimEvent.countDocuments({organizationId,claimId:result.claim._id,action:"claim_settled"})).toBe(0);
 });
 it("settles a claim only once under concurrent finance requests",async()=>{
  const policy=await createPolicy(String(organizationId),String(adminId),historicalPolicyInput);
  const result=await createClaim(String(organizationId),String(policyholderId),"policyholder",{
   policyId:String(policy._id),lossDate:"2024-08-15T12:00:00.000Z",lossType:"collision",
   lossDescription:"A collision caused damage to the insured passenger vehicle.",
   estimatedLossMinor:200000,severity:"medium"
  });
  await transitionClaim(String(organizationId),String(adminId),"organization_admin",String(result.claim._id),"triage");
  await transitionClaim(String(organizationId),String(adminId),"organization_admin",String(result.claim._id),"under_review");
  await transitionClaim(String(organizationId),String(adminId),"organization_admin",String(result.claim._id),"approved","Approved after claim review.");
  const attempts=await Promise.allSettled([
   settleClaim(String(organizationId),String(adminId),"organization_admin",String(result.claim._id),150000,"First authorized settlement."),
   settleClaim(String(organizationId),String(adminId),"organization_admin",String(result.claim._id),150000,"Duplicate settlement attempt.")
  ]);
  expect(attempts.filter(item=>item.status==="fulfilled")).toHaveLength(1);
  expect(await Claim.countDocuments({_id:result.claim._id,organizationId,status:"settled",settlementAmountMinor:150000})).toBe(1);
  expect(await ClaimEvent.countDocuments({organizationId,claimId:result.claim._id,action:"claim_settled",toStatus:"settled"})).toBe(1);
 });
 it("does not expose a policy belonging to another organization",async()=>{
  const otherOrganizationId=new Types.ObjectId();
  await Organization.create({_id:otherOrganizationId,name:"Other Assurance",slug:"other-assurance",createdBy:adminId});
  const otherPolicy=await Policy.create({
   organizationId:otherOrganizationId,policyNumber:"OTHER-001",policyholderUserId:policyholderId,
   productLine:"auto",insuredItem:"Another vehicle",coverageSummary:"Coverage owned by another tenant.",
   coverageLimitMinor:500000,deductibleMinor:50000,currency:"USD",
   effectiveAt:new Date("2024-01-01T00:00:00.000Z"),expiresAt:new Date("2024-12-31T23:59:59.000Z"),
   status:"expired",createdBy:adminId,updatedBy:adminId
  });
  await expect(createClaim(String(organizationId),String(policyholderId),"policyholder",{
   policyId:String(otherPolicy._id),lossDate:"2024-08-15T12:00:00.000Z",lossType:"collision",
   lossDescription:"A collision occurred during the policy coverage period.",
   estimatedLossMinor:200000,severity:"medium"
  })).rejects.toMatchObject({status:404,code:"POLICY_NOT_FOUND"});
 });
});
