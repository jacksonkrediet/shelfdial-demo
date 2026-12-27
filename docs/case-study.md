# ShelfDial case study

By Jackson Krediet, December 2026

## 1. The short version

ShelfDial is a working demo that shows how likely a grocery item is to be in stock at the hour you arrive. It uses 2024 records from grocery delivery warehouses in China. It isn't live stock, and it isn't a product with proven demand.

I set out to turn a course concept into working software and to report honestly how well it worked. On one later week, the forecast beat time of day alone by 4.3% on the Brier score, a measure of prediction error. For the 18 combinations shown in the demo, simple item history did better, and the site says so.

[Open the demo](https://shelfdial.jacksonkrediet.com) or [see the code](https://github.com/jacksonkrediet/shelfdial-demo).

## 2. Where it began

ShelfDial began as a project during my eCornell Product Management Certificate. Throughout the program, I developed a concept around a common retail problem: customers check whether something is in stock, make the trip, and arrive to find it unavailable. Rather than promising perfect inventory accuracy, I wanted to help shoppers make better decisions by communicating uncertainty.

After completing the program, I wanted to take the project beyond coursework and demonstrate that I could turn a product concept into working software. Developing it independently also meant adapting to the data I could access. Public historical data allowed me to explore a different question: how likely is a product to be available when a customer arrives? That became the foundation of ShelfDial.

## 3. Five decisions that shaped ShelfDial

### 1. Prioritizing real data over visual development

I wanted ShelfDial to be an exceptional visual experience, and we had already invested considerable effort into developing the interactive 3D bread. The strongest argument for continuing was that the experience could differentiate the product and make it more memorable. However, I realized that an impressive interface with fictional numbers would undermine its purpose. I paused visual development and redirected our efforts toward building a forecast using 50,000 real item-store histories. Establishing credibility had to come before presentation.

### 2. Establishing success criteria before testing

I approved five evaluation criteria proposed by Claude and authorized one final evaluation using a week of data the forecast had never used. Allowing repeated testing and refinement might have produced stronger results, but it would have weakened the credibility of the final evaluation. I wanted to understand how well the forecast actually performed, not how impressive we could make the results appear. The forecast passed all five criteria during the June 26 to July 2, 2024 evaluation period.

### 3. Being transparent about unfavorable results

Although the forecast outperformed both overall benchmarks, it performed 6.3% worse in Brier score than simple item history for the 18 item-store combinations displayed in the demo. Replacing those combinations could have made ShelfDial appear more accurate. Instead, I approved keeping the original selections and explicitly disclosing their weaker performance. I believed communicating limitations honestly was more valuable than presenting selectively favorable results, especially for a product designed around trust and uncertainty.

### 4. Changing the product direction based on early feedback

My original ambition was to develop ShelfDial as a standalone product. However, none of the four people I asked early on would use it on its own, and the two who tested it wanted it inside a store's own app. Continuing independently was appealing because I had already invested in the concept and its development. Nevertheless, I chose to reposition ShelfDial as a working demonstration of a potential retail feature and portfolio project rather than pursue an unsupported standalone business opportunity.

### 5. Prioritizing simplicity over information density

Earlier designs contained extensive explanations about the forecast, historical records and methodology. While that information supported transparency, I felt the experience required too much reading and would confuse visitors. I requested a simpler design, reducing the proposed main page from 439 words to 135 while preserving the detailed evidence on a separate page. The objective was to help shoppers understand the forecast quickly without sacrificing access to important information.

## 4. How the forecast works

ShelfDial employs a statistical forecasting model that incorporates past availability patterns by time of day, product, store and individual item-store history. The model uses a rolling 14-day historical window and, to decrease the influence of small samples, prioritizes broader patterns over individual records.

We evaluated performance using the Brier score, which computes the average squared difference between predicted probabilities and actual outcomes. A lower score indicates better probabilistic predictions. We tested calibration to see whether predicted availability probabilities matched observed availability rates, with a final calibration error of 0.83 percentage points.

To minimize data leakage, each forecast used only historical data preceding its evaluation week. Automated tests confirmed that changing future observations did not affect earlier forecasts. We froze the forecast and established success criteria before authorizing a single final evaluation. The forecast met all five requirements, although simple 28-day item-store history performed better for the 18 combinations shown in the demonstration.

The dataset reflects Chinese grocery delivery warehouses in 2024. The final evaluation covered June 26 to July 2, 2024, so ShelfDial demonstrates historical forecasting rather than providing real-time local inventory data.

## 5. What the evidence says

### The forecast

Claude Code ran the frozen forecast's final evaluation once, using data from June 26 to July 2, 2024, across 50,000 item-store histories.

| ShelfDial said | Average forecast | Actually in stock |
|---|---|---|
| High | 93% | 93% |
| Medium | 74% | 74% |
| Low | 51% | 56% |

- **Overall, small gains.** The Brier score improved by 4.3% over time of day alone and by 3.4% over item history.
- **The items in the demo did worse.** For the 18 item-store combinations displayed in the demo, the Brier score was 6.3% worse than simple item history. Actual availability averaged 90.5%, compared with an average forecast of 83.7%.
- **One summer week at delivery warehouses in China** can't show how it would do today, in other seasons or in walk-in stores.

### Shoppers

Five people provided feedback: two through video interviews and three in writing. Three responses contained correct explanations of the 77% forecast, one could not be confirmed, and one participant didn't understand it, by my account. Two of the three correct responses relied on my confirmation, closely matched sample answers prepared beforehand, and were not independently verified. One of those participants also called me during the test, so I cannot establish whether their understanding was unaided. I knew at least four of the five participants personally.

- **Two people completed a test,** both on an earlier version of the page. One explained 77% correctly. The other's recording was lost, so I can't confirm their answer.
- **Two people sent written replies** about the newer page. Both described 77% as the chance of finding the bread on arrival. One wondered why it wasn't higher after two perfect weeks. The other didn't realize at first that the times on the graph can be chosen.
- **One person commented informally.** They liked the pictures but saw no reason to use ShelfDial when retailers' own apps already show what's in stock. They also told me that they didn't understand the 77% and would want 90% or more before making a trip. I'm the only source for those last two points.

My target was for at least 4 of 5 testers to explain the number correctly, and the last three were meant to be people I didn't know. **I didn't meet it,** and I waived it as a launch requirement. This feedback helped me find problems. It doesn't prove that shoppers understand the forecast or want it.

## 6. Who did what

I came up with the concept, set the direction, made the product decisions, approved each step and tested the page on an iPhone and a PC. AI tools wrote the code.

| Who | Work |
|---|---|
| Claude Code | The first prototype, the forecast and the live 3D loaf |
| Codex | The page visitors see, and a code review of the loaf |
| Claude | The data check, the test criteria and scorer, the page designs, the logo files, reviews, and first drafts of sections 1, 5 and 6 |
| ChatGPT | Coordination, the forecast plan, design reviews, the food pictures other than the loaf, and corrections to section 4 |

The data is [FreshRetailNet-50K](https://huggingface.co/datasets/Dingdong-Inc/FreshRetailNet-50K) by Dingdong-Inc, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Its records were combined into forecasts, and Dingdong-Inc doesn't endorse this project.

The loaf: ["Homemade Bread .::RAWscan::."](https://sketchfab.com/3d-models/homemade-bread-rawscan-f95a2e18d8454902a779360306d680c5) by Andrea Spognetta (Spogna), licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Modified: color, surface textures and minor geometry adjusted for ShelfDial, then converted and compressed for the browser. The author doesn't endorse this project.

## 7. What I'd do differently

If I were to start ShelfDial again, I would prioritize customer discovery earlier in the development process. We invested time in building the experience before fully understanding whether customers wanted a standalone product. I would also interview a broader group of shoppers outside my personal network to reduce potential bias. This experience reinforced that building a technically impressive product is not the same as building something customers need. Earlier validation could have helped me identify that distinction sooner and prioritize development more effectively.
