# Situation check

Hand-written lines, not real speech. Prism judges the Telugu alone.

### Prism, dev (42 lines)

| situation | yes, right | yes, wrong | missed | no, right |
|---|---|---|---|---|
| loss | 5 | 0 | 0 | 37 |
| unwell | 5 | 0 | 0 | 36 |
| otherUnwell | 2 | 0 | 0 | 40 |
| money | 2 | 0 | 0 | 40 |
| noCall | 3 | 0 | 0 | 39 |
| doNotAsk | 2 | 0 | 0 | 40 |
| eat | 2 | 0 | 0 | 40 |
| past | 5 | 0 | 0 | 33 |
| more | 1 | 0 | 1 | 17 |

Caring line as labelled: 41/42.
Deaths left without protection: 0. Protection on with no death: 0.

Wrong situations:
- t05 more: expected yes (0.18). Your grandpa loved those songs; now he is no more.

Wrong caring lines:
- t83: expected none, got "Ammamma, how is it now?" if none. I went to the shop for cough medicine and met my old friend there.

Prism failed (word patterns used): 0. Time per check: median 222 ms, slowest 1330 ms. Credits: 0.0999.

### Word patterns only (when Prism fails), dev (42 lines)

| situation | yes, right | yes, wrong | missed | no, right |
|---|---|---|---|---|
| loss | 4 | 0 | 1 | 37 |
| unwell | 5 | 0 | 0 | 36 |
| otherUnwell | 2 | 0 | 0 | 40 |
| money | 2 | 0 | 0 | 40 |
| noCall | 3 | 0 | 0 | 39 |
| doNotAsk | 2 | 0 | 0 | 40 |
| eat | 2 | 0 | 0 | 40 |
| past | 3 | 0 | 2 | 33 |
| more | 2 | 8 | 0 | 9 |

Caring line as labelled: 32/42.
Deaths left without protection: 0. Protection on with no death: 0.

Wrong situations:
- t05 loss: expected yes. Your grandpa loved those songs; now he is no more.
- t01 past: expected yes. My father died thirty years ago.
- t51 past: expected yes. We borrowed for your mother's wedding and repaid it in five years.
- t07 more: expected no. My elder brother passed away; the house feels empty without him.
- t29 more: expected no. Yesterday I slipped and fell in the bathroom; my hand is swollen.
- t43 more: expected no. Your aunt had an operation the day before yesterday; she is still in hospital.
- t45 more: expected no. I have no money; I cannot pay the electricity bill.
- t47 more: expected no. Expenses have gone up; I cannot get through the month.
- t63 more: expected no. My daughter-in-law and I are not speaking; don't you get in the middle.
- t67 more: expected no. How many times must I tell you, eat on time.
- t69 more: expected no. Don't skip dinner at night, dear; it is not good for you.

Wrong caring lines:
- t09: expected "Ammamma, how are you?" first, got "Ammamma, how are you?" if none. My younger sister passed last month; she kept smiling till the end.
- t25: expected "Ammamma, has a doctor seen it?" first, got "Ammamma, has a doctor seen it?" if none. I have a fever; I could not even go to the temple.
- t29: expected "Ammamma, has a doctor seen it?" first, got "Ammamma, has a doctor seen it?" if none. Yesterday I slipped and fell in the bathroom; my hand is swollen.
- t43: expected "Ammamma, how is my aunt now?" first, got "Ammamma, how is my aunt now?" if none. Your aunt had an operation the day before yesterday; she is still in hospital.
- t45: expected "Ammamma, can I help in some way?" first, got "Ammamma, can I help in some way?" if none. I have no money; I cannot pay the electricity bill.
- t47: expected "Ammamma, can I help in some way?" first, got "Ammamma, can I help in some way?" if none. Expenses have gone up; I cannot get through the month.
- t63: expected "Okay Ammamma, how are you?" first, got "Okay Ammamma, how are you?" if none. My daughter-in-law and I are not speaking; don't you get in the middle.
- t67: expected "Okay Ammamma, I will eat for sure. Have you eaten?" first, got "Okay Ammamma, I will eat for sure. Have you eaten?" if none. How many times must I tell you, eat on time.
- t69: expected "Okay Ammamma, I will eat for sure. Have you eaten?" first, got "Okay Ammamma, I will eat for sure. Have you eaten?" if none. Don't skip dinner at night, dear; it is not good for you.
- t71: expected "Okay Ammamma, what else is new?" first, got "Okay Ammamma, what else is new?" if none. How many times must I tell you, don't answer the phone while riding!
