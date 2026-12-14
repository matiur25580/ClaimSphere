import {Schema,model,Types} from "mongoose";

interface PolicyEventRecord {
 organizationId:Types.ObjectId;
 policyId:Types.ObjectId;
 actorId:Types.ObjectId;
 action:string;
 fromStatus?:string|null;
 toStatus?:string|null;
 metadata?:Record<string,unknown>;
 occurredAt?:Date;
 createdAt?:Date;
}
const policyEventSchema=new Schema<PolicyEventRecord>({
 organizationId:{type:Schema.Types.ObjectId,ref:"Organization",required:true,immutable:true,index:true},
 policyId:{type:Schema.Types.ObjectId,ref:"Policy",required:true,immutable:true,index:true},
 actorId:{type:Schema.Types.ObjectId,ref:"User",required:true,immutable:true},
 action:{type:String,required:true,trim:true,maxlength:80,immutable:true},
 fromStatus:{type:String,default:null,immutable:true},
 toStatus:{type:String,default:null,immutable:true},
 metadata:{type:Schema.Types.Mixed,default:{},immutable:true},
 occurredAt:{type:Date,required:true,default:Date.now,immutable:true}
},{timestamps:{createdAt:true,updatedAt:false},strict:"throw"});
policyEventSchema.index({organizationId:1,policyId:1,occurredAt:1});
export const PolicyEvent=model<PolicyEventRecord>("PolicyEvent",policyEventSchema);
