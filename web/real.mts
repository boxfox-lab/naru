import {createWalletClient, createPublicClient, http, parseAbi, defineChain} from "viem";
import {privateKeyToAccount} from "viem/accounts";
const ESCROW="0x123222a0040A43fc7cddC11eaB568969A2bDd108" as const;
const TOKEN="0x3AB6dbdc72BfFAd2beaa1CAF6aDD34d16adA8CFc" as const;
process.env.NEXT_PUBLIC_ESCROW_ADDRESS=ESCROW; process.env.NEXT_PUBLIC_TOKEN_ADDRESS=TOKEN;
const chain=defineChain({id:91342,name:"fork",nativeCurrency:{name:"ETH",symbol:"ETH",decimals:18},rpcUrls:{default:{http:["https://sepolia-rpc.giwa.io"]}}});
const acct=privateKeyToAccount("0x***REMOVED-PRIVATE-KEY***");
const pub=createPublicClient({chain,transport:http()});
const wal=createWalletClient({account:acct,chain,transport:http()});
const M=parseAbi(["function mint(address,uint256)","function balanceOf(address) view returns (uint256)","function approve(address,uint256) returns (bool)","function allowance(address,address) view returns (uint256)"]);

const {draftFromGoal, GOALS} = await import("/Volumes/T7/projects/naru/web/lib/demo/seed");
const {fundCampaign} = await import("/Volumes/T7/projects/naru/web/lib/fund");

const goal = GOALS[0];
const c = {...draftFromGoal(goal,"물결 MULGYEOL"), title:"토큰 런칭 테스트", product:"NARU", discountCode:"NARU10"};
const total = c.terms.reduce((s,t)=>s+t.budget,0);
console.log(`캠페인: ${c.title} / 목표 ${goal.title} / KPI ${c.terms.length}개 / 예치 ${total.toLocaleString()}원`);

// 이미 보유
console.log("mKRW 잔액:", (await pub.readContract({address:TOKEN,abi:M,functionName:"balanceOf",args:[acct.address]}) as bigint)/10n**18n);

// 프론트와 똑같은 경로로 서명 2회
const provider = {
  async request({method,params}:{method:string;params?:any[]}) {
    if (method!=="eth_sendTransaction") throw new Error(method);
    const p=params![0];
    return await wal.sendTransaction({to:p.to,data:p.data});
  },
};
const r = await fundCampaign(provider as any, acct.address, c as any);
console.log("fundCampaign →", r);
if(r.txHash){
  const rc = await pub.waitForTransactionReceipt({hash:r.txHash as `0x${string}`});
  console.log(`영수증: status=${rc.status} block=${rc.blockNumber} gas=${rc.gasUsed} 로그=${rc.logs.length}건`);
  console.log("에스크로 보유 mKRW:", (await pub.readContract({address:TOKEN,abi:M,functionName:"balanceOf",args:[ESCROW]}) as bigint)/10n**18n);
}
