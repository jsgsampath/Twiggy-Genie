export function diagnostic(error:unknown){
 const e=error instanceof Error?error:new Error(String(error));
 let message=e.message;
 for(const key of ['DATABASE_URL','GROQ_API_KEY','JWT_SECRET']){
  const secret=process.env[key];if(secret)message=message.replaceAll(secret,'[redacted]');
 }
 message=message.replace(/postgres(?:ql)?:\/\/[^\s]+/gi,'[redacted database URL]').replace(/(?:AIza|AQ\.|gsk_)[\w.-]+/g,'[redacted]');
 return {name:e.name,code:(e as Error & {code?:string}).code,message:message.slice(0,1600)};
}
