import type {GatewayPort,Network,OwnerActivityPort,OwnerPort} from '@warppact/v1';
import {h,notice,errorPanel,errorCode,loading,announce} from './ui.js';
import {parseRoute,href,title,type Route} from './routes.js';
import {discoverWallets,connectWallet,walletNotice,accountCard,accountView,type WalletInfo,type WalletState} from './owner.js';
import {policyView} from './policy.js';
import {operationItem,receiptView} from './activity.js';

export type Mode='fixture'|'live';
export type AppDeps={
 mode:Mode;
 network:Network;
 owner:OwnerPort;
 activity:OwnerActivityPort;
 receipts:GatewayPort|null;
 cardano:()=>unknown;
 now:()=>bigint;
};

export function mount(root:HTMLElement,deps:AppDeps):{navigate(path:string):void} {
 let wallet:WalletState={kind:'idle'};
 let token=0;
 let opener:HTMLElement|null=null;

 const status=h('div',{id:'wp-status',class:'visually-hidden',role:'status','aria-live':'polite'});
 const walletArea=h('div',{class:'wallet-area'});
 const main=h('main',{id:'main',tabindex:'-1'});
 const dialog=h('dialog',{id:'wp-wallet-dialog','aria-labelledby':'wp-wallet-dialog-title'});
 const networkLabel=deps.network==='preprod'?'Preprod testnet':'Local devnet';
 const header=h('header',{class:'site-header'},
  h('a',{class:'brand',href:'/','data-link':true},'WarpPact'),
  h('span',{class:'badge network',id:'wp-network'},networkLabel),
  deps.mode==='fixture'?h('span',{class:'badge fixture',id:'wp-fixture'},'Synthetic test data, not on chain'):null,
  walletArea);
 root.replaceChildren(
  h('a',{class:'skip-link',href:'#main'},'Skip to main content'),
  header,main,
  h('footer',{class:'site-footer'},h('p',null,`${networkLabel} only. Test funds have no value. Owner keys stay in your wallet.`)),
  dialog,status);

 root.querySelector('.skip-link')!.addEventListener('click',event=>{event.preventDefault();main.focus();});

 function renderWalletArea():void {
  walletArea.replaceChildren();
  if(wallet.kind==='connected'){
   const disconnect=h('button',{type:'button',class:'secondary'},'Disconnect');
   disconnect.addEventListener('click',()=>{wallet={kind:'idle'};renderWalletArea();announce('Wallet disconnected');void render(false);});
   walletArea.append(h('span',{class:'badge ok',id:'wp-wallet-state'},`${wallet.wallet.name} connected`),disconnect);
  }else if(wallet.kind==='connecting'){
   walletArea.append(h('span',{class:'badge',id:'wp-wallet-state','aria-busy':'true'},`Connecting ${wallet.wallet.name}`));
  }else{
   const button=h('button',{type:'button',id:'wp-connect'},'Connect wallet');
   button.addEventListener('click',()=>openWalletDialog(button));
   walletArea.append(button);
  }
 }

 function openWalletDialog(from:HTMLElement):void {
  opener=from;
  const wallets=discoverWallets(deps.cardano());
  const close=h('button',{type:'button',class:'secondary'},'Cancel');
  close.addEventListener('click',()=>dialog.close());
  const body=wallets.length
   ?h('ul',{class:'wallet-list'},...wallets.map(w=>{const b=h('button',{type:'button','data-wallet':w.key},`${w.name}`,h('span',{class:'muted'},` CIP-30 ${w.apiVersion}`));b.addEventListener('click',()=>{dialog.close();void connect(w);});return h('li',null,b);}))
   :notice('info','No wallet found','No CIP-30 wallet extension was detected in this browser. Install a wallet that supports Preprod, then reload.');
  dialog.replaceChildren(h('h2',{id:'wp-wallet-dialog-title'},'Connect an owner wallet'),
   h('p',null,'The wallet only shares its address and network now. Every owner action is reviewed and signed in the wallet.'),body,h('p',null,close));
  dialog.showModal();
 }
 dialog.addEventListener('close',()=>{
  if(wallet.kind==='connecting')return;
  if(opener&&opener.isConnected)opener.focus();
  opener=null;
 });

 async function connect(info:WalletInfo):Promise<void> {
  wallet={kind:'connecting',wallet:info};renderWalletArea();announce(`Connecting ${info.name}`);
  wallet=await connectWallet(deps.cardano(),info);
  renderWalletArea();
  announce(wallet.kind==='connected'?`${info.name} connected`:walletNotice(wallet,deps.network)?.querySelector('.notice-title')?.textContent??'Wallet not connected');
  await render(false);
  const target=wallet.kind==='connected'?document.getElementById('wp-wallet-state'):document.getElementById('wp-connect');
  (target as HTMLElement|null)?.setAttribute('tabindex','-1');
  (target as HTMLElement|null)?.focus();
  opener=null;
 }

 function tabs(route:Route&{id:string}):HTMLElement {
  const items:[Route,string][]=[[{name:'account',id:route.id},'Overview'],[{name:'policy',id:route.id},'Policy'],[{name:'activity',id:route.id,op:null},'Activity']];
  return h('nav',{class:'tabs','aria-label':'Account sections'},h('ul',null,...items.map(([target,label])=>
   h('li',null,h('a',{href:href(target),'data-link':true,'aria-current':target.name===route.name?'page':undefined},label)))));
 }

 async function load<T>(current:number,slot:HTMLElement,label:string,run:()=>Promise<T>,show:(value:T)=>Node|Promise<Node>):Promise<void> {
  slot.replaceChildren(loading(label));slot.setAttribute('aria-busy','true');
  let node:Node;
  try{node=await show(await run());}catch(error){node=errorPanel(error,()=>void load(current,slot,label,run,show));}
  if(current!==token)return;
  slot.replaceChildren(node);slot.removeAttribute('aria-busy');
 }

 function homeView(current:number):HTMLElement[] {
  const walletSection=h('section',{'aria-labelledby':'wp-owner-wallet'},h('h2',{id:'wp-owner-wallet'},'Owner wallet'));
  if(wallet.kind==='connected')walletSection.append(h('p',null,'Connected wallet key hash: ',h('code',{class:'hash',id:'wp-owner-key'},wallet.ownerKeyHash)));
  else{
   const notice_=walletNotice(wallet,deps.network);
   walletSection.append(notice_??h('p',null,'Connect the wallet that owns your accounts. Reading balances does not need a wallet; owner actions do.'));
   if(discoverWallets(deps.cardano()).length===0)walletSection.append(notice('info','No wallet found','No CIP-30 wallet extension was detected in this browser.'));
  }
  const accountsSlot=h('div');
  void load(current,accountsSlot,'Loading accounts...',()=>deps.activity.accounts(),descriptors=>descriptors.length
   ?h('ul',{class:'cards'},...descriptors.map(d=>accountCard(d,wallet)))
   :notice('info','No accounts yet','No account is registered for this owner session.',h('p',null,h('a',{href:'/accounts/new','data-link':true},'Create an account'))));
  return [
   h('h1',{tabindex:'-1'},'Owner console'),
   h('p',{class:'lead'},'Fund a script-controlled account, grant an agent a narrow spending mandate and recover funds without the gateway.'),
   walletSection,
   h('section',{'aria-labelledby':'wp-accounts'},h('h2',{id:'wp-accounts'},'Accounts'),accountsSlot),
  ];
 }

 function accountRoute(route:Route&{id:string},current:number):HTMLElement[] {
  const slot=h('div');
  const heading=h('h1',{tabindex:'-1'},route.name==='account'?'Account':route.name==='policy'?'Spending policy':'Activity');
  const nodes=[h('p',{class:'crumb'},h('a',{href:'/','data-link':true},'All accounts')),heading,h('p',{class:'account-id'},h('code',{class:'hash'},route.id)),tabs(route),slot];
  if(route.name==='account')void load(current,slot,'Loading account...',()=>deps.owner.read(route.id),a=>accountView(a,deps.now(),deps.network));
  if(route.name==='policy')void load(current,slot,'Loading policy...',()=>deps.owner.read(route.id),a=>policyView(a,deps.now()));
  if(route.name==='activity'){
   const receiptSlot=h('div');
   nodes.splice(nodes.length-1,0,receiptSlot);
   if(route.op){
    const op=route.op;
    if(!deps.receipts)receiptSlot.append(notice('info','Receipt unavailable','No receipt reader is configured for this console.'));
    else void load(current,receiptSlot,'Loading receipt...',async()=>{
     try{return await deps.receipts!.getReceipt(route.id,op);}catch(error){if(errorCode(error)==='NOT_CONFIRMED')return null;throw error;}
    },receipt=>receipt?receiptView(receipt):notice('warn','Receipt pending','This payment is not confirmed yet. A receipt exists only after inclusion plus one newer block.'));
   }
   const items=h('ol',{class:'cards',id:'wp-activity'});
   const more=h('p');
   const page=async(cursor:string|null):Promise<void>=>{
    const result=await deps.activity.activity(route.id,cursor);
    items.append(...result.items.map(operationItem));
    more.replaceChildren();
    if(result.nextCursor){const b=h('button',{type:'button',class:'secondary'},'Load older activity');b.addEventListener('click',()=>{b.disabled=true;void page(result.nextCursor).then(()=>announce('Older activity loaded'),error=>more.replaceChildren(errorPanel(error)));});more.append(b);}
   };
   void load(current,slot,'Loading activity...',()=>page(null),()=>{
    if(!items.children.length)return notice('info','No activity yet','No payment has been requested from this account.');
    const f=document.createDocumentFragment();f.append(h('h2',null,'Operations'),items,more);return f;
   });
  }
  return nodes;
 }

 function unavailableView(heading:string):HTMLElement[] {
  return [h('h1',{tabindex:'-1'},heading),notice('info','Not available in this build','This page is not part of the current release yet.'),h('p',null,h('a',{href:'/','data-link':true},'Back to the owner console'))];
 }

 async function render(moveFocus:boolean):Promise<void> {
  const current=++token;
  const route=parseRoute(location.pathname,location.search);
  document.title=title(route);
  let nodes:HTMLElement[];
  switch(route.name){
   case 'home':nodes=homeView(current);break;
   case 'account':case 'policy':case 'activity':nodes=accountRoute(route,current);break;
   case 'new':nodes=unavailableView('Create account');break;
   case 'connect':nodes=unavailableView('Connect an agent');break;
   default:nodes=[h('h1',{tabindex:'-1'},'Page not found'),h('p',null,h('a',{href:'/','data-link':true},'Back to the owner console'))];
  }
  main.replaceChildren(...nodes);
  if(moveFocus){main.querySelector('h1')?.focus();announce(document.title.replace(/ - WarpPact$/,''));}
 }

 function navigate(path:string):void {
  history.pushState(null,'',path);void render(true);
 }
 root.addEventListener('click',event=>{
  const link=(event.target as Element|null)?.closest?.('a[data-link]') as HTMLAnchorElement|null;
  if(!link||event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
  const url=new URL(link.href);
  if(url.origin!==location.origin)return;
  event.preventDefault();navigate(url.pathname+url.search);
 });
 addEventListener('popstate',()=>void render(true));
 renderWalletArea();
 void render(false);
 return {navigate};
}
