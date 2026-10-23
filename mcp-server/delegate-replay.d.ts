import type {AuthorityRow} from './authority-engine.js';
/** Local private diagnostic. Complete ledger snapshots required. No execution. */
export function replayDelegateAudit(input:{authorityRows:AuthorityRow[];actionRows?:AuthorityRow[]}):{
  schemaVersion:1;authority:AuthorityRow[];actions:AuthorityRow[];
  unresolved:{id:string;intentHash:string;status:'unknown'}[];limitations:string[];
};
