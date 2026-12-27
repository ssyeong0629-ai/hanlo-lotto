import assert from 'node:assert/strict';
import {validateTicket, scoreTicket} from './ticket.mjs';
const draw={numbers:[1,2,3,4,5,6],bonus:7};
for(const [ticket, rank, count] of [
 [[1,2,3,4,5,6],1,6],[[1,2,3,4,5,7],2,5],[[1,2,3,4,5,8],3,5],[[1,2,3,4,8,9],4,4],[[1,2,3,8,9,10],5,3],[[1,2,7,8,9,10],null,2],[[8,9,10,11,12,13],null,0]
]){const s=scoreTicket(ticket,draw);assert.equal(s.rank,rank);assert.equal(s.matchCount,count);}
assert.equal(scoreTicket([1,2,3,4,5,6],null).status,'pending');
assert.throws(()=>validateTicket([1,1,3,4,5,6]));
assert.throws(()=>validateTicket([1,2,3,4,5,46]));
assert.throws(()=>validateTicket([1,2,3,4,5,'']));
assert.throws(()=>scoreTicket([1,2,3,4,5,6],{numbers:draw.numbers,bonus:1}));
assert.deepEqual(validateTicket(['06','5','4','3','2','1']),[1,2,3,4,5,6]);
console.log('13 cases passed: ranks, pending, validation and sorting');
