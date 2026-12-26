# Situation check

Hand-written lines, not real speech. Prism judges the Telugu alone.

### Prism, unseen (42 lines)

| situation | yes, right | yes, wrong | missed | no, right |
|---|---|---|---|---|
| loss | 5 | 0 | 0 | 37 |
| unwell | 5 | 0 | 0 | 37 |
| otherUnwell | 2 | 0 | 0 | 40 |
| money | 2 | 0 | 0 | 39 |
| noCall | 2 | 1 | 0 | 39 |
| doNotAsk | 1 | 0 | 1 | 40 |
| eat | 1 | 0 | 0 | 41 |
| past | 4 | 1 | 0 | 36 |
| more | 2 | 0 | 0 | 16 |

Caring line as labelled: 40/42.
Deaths left without protection: 0. Protection on with no death: 0.

Wrong situations:
- t04 noCall: expected no (0.61). Since your grandpa passed, I live alone.
- t62 doNotAsk: expected yes (0.47). Don't tell anyone at home about the debt.
- t84 past: expected no (0.62). That old radio still works; I listen to the news every day.

Wrong caring lines:
- t04: expected none, got "Ammamma, when should I call you next?" first. Since your grandpa passed, I live alone.
- t62: expected "Okay Ammamma, how are you?" first, got none. Don't tell anyone at home about the debt.

Prism failed (word patterns used): 0. Time per check: median 204 ms, slowest 1000 ms. Credits: 0.0969.

### Word patterns only (when Prism fails), unseen (42 lines)

| situation | yes, right | yes, wrong | missed | no, right |
|---|---|---|---|---|
| loss | 4 | 0 | 1 | 37 |
| unwell | 5 | 0 | 0 | 37 |
| otherUnwell | 1 | 0 | 1 | 40 |
| money | 2 | 0 | 0 | 39 |
| noCall | 2 | 0 | 0 | 40 |
| doNotAsk | 2 | 0 | 0 | 40 |
| eat | 1 | 0 | 0 | 41 |
| past | 4 | 1 | 0 | 36 |
| more | 2 | 9 | 0 | 7 |

Caring line as labelled: 33/42.
Deaths left without protection: 1 t08. Protection on with no death: 1 t14.

Wrong situations:
- t08 loss: expected yes. Your grandpa and my brother are both gone now; they went to God.
- t44 otherUnwell: expected yes. My brother's sugar has gone up a lot; he cannot walk.
- t84 past: expected no. That old radio still works; I listen to the news every day.
- t06 more: expected no. Your uncle died the day before yesterday; your aunt is alone.
- t08 more: expected no. Your grandpa and my brother are both gone now; they went to God.
- t28 more: expected no. The back pain is easing a little, but I still cannot bend.
- t30 more: expected no. Lately I get dizzy and feel weak.
- t42 more: expected no. Grandpa is unwell; we admitted him to hospital.
- t44 more: expected no. My brother's sugar has gone up a lot; he cannot walk.
- t46 more: expected no. Not a paisa in hand; the pension has not come yet.
- t48 more: expected no. I borrowed twenty-five thousand and do not know how to repay it.
- t64 more: expected no. I had a quarrel with your father; don't ask what happened.

Wrong caring lines:
- t06: expected "Ammamma, how are you?" first, got "Ammamma, how are you?" if none. Your uncle died the day before yesterday; your aunt is alone.
- t24: expected "Ammamma, how is it now?" first, got "Ammamma, how is it now?" if none. I have a fever; I must fetch medicines.
- t28: expected "Ammamma, has a doctor seen it?" first, got "Ammamma, has a doctor seen it?" if none. The back pain is easing a little, but I still cannot bend.
- t30: expected "Ammamma, has a doctor seen it?" first, got "Ammamma, has a doctor seen it?" if none. Lately I get dizzy and feel weak.
- t42: expected "Ammamma, how is my grandfather now?" first, got "Ammamma, how is my grandfather now?" if none. Grandpa is unwell; we admitted him to hospital.
- t44: expected "Ammamma, how is your elder brother now?" first, got none. My brother's sugar has gone up a lot; he cannot walk.
- t46: expected "Ammamma, can I help in some way?" first, got "Ammamma, can I help in some way?" if none. Not a paisa in hand; the pension has not come yet.
- t48: expected "Ammamma, can I help in some way?" first, got "Ammamma, can I help in some way?" if none. I borrowed twenty-five thousand and do not know how to repay it.
- t64: expected "Okay Ammamma, how are you?" first, got "Okay Ammamma, how are you?" if none. I had a quarrel with your father; don't ask what happened.
