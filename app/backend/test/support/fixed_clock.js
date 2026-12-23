/* Test-harness preload — never required by production code. Every process of a clocked gate phase sees
   ONE controlled wall clock: offset = CK_CLOCK_TARGET - CK_CLOCK_ANCHOR (epoch ms) is identical in every
   process of the phase, so servers and suites share a simulated clock that starts at a fixed
   family-local instant and flows at real speed. Production curfew code runs unchanged against it.
   Refused outside the dev environment. */
'use strict';
const T=Number(process.env.CK_CLOCK_TARGET), A=Number(process.env.CK_CLOCK_ANCHOR);
if(!Number.isFinite(T)||!Number.isFinite(A))throw new Error('fixed_clock: CK_CLOCK_TARGET and CK_CLOCK_ANCHOR are required');
if((process.env.CK_ENV||'dev')!=='dev')throw new Error('fixed_clock: refused outside the dev environment');
const RealDate=Date, off=T-A;
class ControlledDate extends RealDate{ constructor(...a){ if(a.length===0)super(RealDate.now()+off); else super(...a); } static now(){ return RealDate.now()+off; } }
globalThis.Date=ControlledDate;
