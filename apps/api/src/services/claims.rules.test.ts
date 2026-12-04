import {describe,expect,it} from "vitest";
import {canRoleTransition,canTransitionClaim,derivePolicyStatus,isEvidenceMetadataSafe,isLossCovered} from "./claims.rules.js";
describe("policy coverage rules",()=>{
 it("requires a loss date inside the effective coverage window",()=>{
  expect(isLossCovered("active","2026-01-01","2026-12-31","2026-06-01")).toBe(true);
  expect(isLossCovered("active","2026-01-01","2026-12-31","2025-12-31")).toBe(false);
  expect(isLossCovered("draft","2026-01-01","2026-12-31","2026-06-01")).toBe(false);
 });
 it("preserves coverage for losses that occurred during a policy term after the policy expires",()=>{
  expect(isLossCovered("expired","2025-01-01","2025-12-31","2025-11-15")).toBe(true);
  expect(isLossCovered("expired","2025-01-01","2025-12-31","2026-01-01")).toBe(false);
  expect(isLossCovered("expired","2025-01-01","2025-12-31","2024-12-31")).toBe(false);
 });
 it("does not treat cancelled policies as covered without cancellation-effective-date data",()=>{
  expect(isLossCovered("cancelled","2025-01-01","2025-12-31","2025-06-01")).toBe(false);
 });
 it("rejects invalid date values",()=>{
  expect(isLossCovered("active","invalid","2026-12-31","2026-06-01")).toBe(false);
  expect(isLossCovered("active","2026-01-01","2026-12-31","invalid")).toBe(false);
 });
});
describe("claim lifecycle rules",()=>{
 it("allows only explicit workflow transitions",()=>{
  expect(canTransitionClaim("submitted","triage")).toBe(true);
  expect(canTransitionClaim("under_review","approved")).toBe(true);
  expect(canTransitionClaim("closed","investigation")).toBe(false);
  expect(canTransitionClaim("approved","rejected")).toBe(false);
 });
});
describe("evidence metadata safety",()=>{
 it("accepts bounded metadata with checksum and opaque storage reference",()=>{
  expect(isEvidenceMetadataSafe({sizeBytes:1024,sha256:"a".repeat(64),storageRef:"externalObject_123"})).toBe(true);
 });
 it("rejects unsafe size, checksum and path-like storage references",()=>{
  expect(isEvidenceMetadataSafe({sizeBytes:26*1024*1024,sha256:"a".repeat(64),storageRef:"externalObject_123"})).toBe(false);
  expect(isEvidenceMetadataSafe({sizeBytes:1024,sha256:"bad",storageRef:"externalObject_123"})).toBe(false);
  expect(isEvidenceMetadataSafe({sizeBytes:1024,sha256:"a".repeat(64),storageRef:"../../etc/passwd"})).toBe(false);
 });
});

describe("claim transition authorization",()=> {
 it("limits each workflow action to the responsible role groups",()=> {
  expect(canRoleTransition("claims_manager","triage")).toBe(true);
  expect(canRoleTransition("policyholder","triage")).toBe(false);
  expect(canRoleTransition("fraud_investigator","investigation")).toBe(true);
  expect(canRoleTransition("claims_adjuster","approved")).toBe(false);
  expect(canRoleTransition("finance_officer","approved")).toBe(true);
  expect(canRoleTransition("auditor","closed")).toBe(false);
 });
});

describe("policy lifecycle derivation",()=>{
 const now=new Date("2026-06-15T12:00:00.000Z");
 it("marks future-effective policies as drafts",()=>{
  expect(derivePolicyStatus("2026-07-01T00:00:00.000Z","2027-07-01T00:00:00.000Z",now)).toBe("draft");
 });
 it("marks policies covering the current instant as active",()=>{
  expect(derivePolicyStatus("2026-01-01T00:00:00.000Z","2026-12-31T23:59:59.000Z",now)).toBe("active");
 });
 it("marks historical policies as expired instead of drafts",()=>{
  expect(derivePolicyStatus("2025-01-01T00:00:00.000Z","2025-12-31T23:59:59.000Z",now)).toBe("expired");
 });
 it("rejects invalid or reversed policy terms",()=>{
  expect(()=>derivePolicyStatus("invalid","2026-12-31",now)).toThrow(RangeError);
  expect(()=>derivePolicyStatus("2026-12-31","2026-01-01",now)).toThrow(RangeError);
 });
});
