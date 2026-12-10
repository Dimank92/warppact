import {parseQuantity,type Account} from '@warppact/v1';
import {h,amount,code,field,list,notice,formatUtc} from './ui.js';
import {authority,confidenceNotice} from './owner.js';

export function policyView(account:Account,nowMs:bigint):HTMLElement {
 const policy=account.policy,auth=authority(account,nowMs);
 const status=auth.state==='active'?h('span',{class:'badge ok'},'Active')
  :auth.state==='expired'?h('span',{class:'badge warn'},'Expired')
  :h('span',{class:'badge'},policy.ceiling===null?'Never granted':'Revoked');
 const remaining=policy.ceiling===null?'0':(parseQuantity(policy.ceiling)-parseQuantity(policy.spent)).toString();
 const section=h('section',{'aria-labelledby':'wp-policy'});
 section.append(
  h('h2',{id:'wp-policy'},'Delegated spending'),
  confidenceNotice(account)??'',
  list(
   field('Status',status,'wp-policy-status'),
   field('Lifetime budget',policy.ceiling===null?'Not set':amount(policy.ceiling)),
   field('Spent to date',amount(policy.spent),'wp-spent'),
   field('Budget remaining',amount(remaining)),
   field('Available now',amount(auth.available)),
   field('Per-payment cap',policy.enabled?amount(policy.cap):'None'),
   field('Delegate key hash',policy.delegateKeyHash?code(policy.delegateKeyHash):'None'),
   field('Approved merchant',policy.payTo?code(policy.payTo):'None'),
   field('Asset','ADA (lovelace)'),
   field('Expiry',policy.enabled?formatUtc(policy.expiryMs):'None'),
  ),
 );
 if(auth.state==='expired')section.append(notice('warn','Mandate expired','The delegate can no longer pay. Expiry needs no transaction; budget and spent amount are kept.'));
 if(auth.state==='inactive'&&policy.ceiling!==null)section.append(notice('info','Mandate revoked','Revocation keeps the lifetime budget and spent amount. A new grant cannot restore spent authority.'));
 section.append(h('p',{class:'muted'},'Policy changes take effect only after the owner-signed transaction is confirmed on chain.'));
 return section;
}
