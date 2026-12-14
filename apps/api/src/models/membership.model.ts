import {Schema,model,Types} from "mongoose";

export type MembershipRole="platform_admin"|"organization_admin"|"claims_manager"|"claims_adjuster"|"fraud_investigator"|"finance_officer"|"auditor"|"policyholder"|"repair_partner";
export type MembershipStatus="active"|"suspended"|"revoked";
interface MembershipRecord {
 userId:Types.ObjectId;
 organizationId:Types.ObjectId;
 role:MembershipRole;
 status:MembershipStatus;
 createdAt?:Date;
 updatedAt?:Date;
}
const schema=new Schema<MembershipRecord>({
 userId:{type:Schema.Types.ObjectId,ref:"User",required:true,index:true},
 organizationId:{type:Schema.Types.ObjectId,ref:"Organization",required:true,index:true},
 role:{type:String,enum:["platform_admin","organization_admin","claims_manager","claims_adjuster","fraud_investigator","finance_officer","auditor","policyholder","repair_partner"],required:true,default:"organization_admin"},
 status:{type:String,enum:["active","suspended","revoked"],default:"active",required:true}
},{timestamps:true});
schema.index({userId:1,organizationId:1},{unique:true});
export const Membership=model<MembershipRecord>("Membership",schema);
