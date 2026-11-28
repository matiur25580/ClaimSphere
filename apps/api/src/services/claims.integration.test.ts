import mongoose, {Types} from "mongoose";
import {afterAll,beforeAll,beforeEach,describe,expect,it} from "vitest";
import {User} from "../models/user.model.js";
import {Organization} from "../models/organization.model.js";
import {Membership} from "../models/membership.model.js";
import {Claim} from "../models/claim.model.js";
import {ClaimEvent} from "../models/claim-event.model.js";
import {Policy} from "../models/policy.model.js";
import {ClaimsError,createClaim,createPolicy} from "./claims.service.js";

const adminId=new Types.ObjectId();
const policyholderId=new Types.ObjectId();
const organizationId=new Types.ObjectId();

beforeAll(async()=>{
 process.env.NODE_ENV="test";
 process.env.MONGODB_URI??="mongodb://127.0.0.1:27017/claimsphere_test?replicaSet=rs0";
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
 await Membership.create({userId:policyholderId,organizationId,role:"policyholder",status:"active"});
});
afterAll(async()=>{await mongoose.disconnect();});

const historicalPolicyInput={
 policyNumber:"HIST-2024-001",
 policyholderUserId:String(policyholderId),
 productLine:"auto",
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
  expect(await Claim.countDocuments({organizationId,policyId:policy._id})).toBe(1);
  expect(await ClaimEvent.countDocuments({organizationId,claimId:result.claim._id,action:"claim_submitted"})).toBe(1);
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
