import {Schema,model,Types} from "mongoose";

interface SessionRecord {
 userId:Types.ObjectId;
 organizationId:Types.ObjectId;
 familyId:string;
 tokenHash:string;
 expiresAt:Date;
 revokedAt?:Date|null;
 replacedBySessionId?:Types.ObjectId|null;
 userAgent?:string;
 ipAddress?:string;
 createdAt?:Date;
 updatedAt?:Date;
}
const schema=new Schema<SessionRecord>({
 userId:{type:Schema.Types.ObjectId,ref:"User",required:true,index:true},
 organizationId:{type:Schema.Types.ObjectId,ref:"Organization",required:true,index:true},
 familyId:{type:String,required:true,index:true},
 tokenHash:{type:String,required:true,unique:true,select:false},
 expiresAt:{type:Date,required:true,index:{expires:0}},
 revokedAt:{type:Date,default:null},
 replacedBySessionId:{type:Schema.Types.ObjectId,ref:"Session",default:null},
 userAgent:{type:String,maxlength:500},
 ipAddress:{type:String,maxlength:64}
},{timestamps:true});
export const Session=model<SessionRecord>("Session",schema);
