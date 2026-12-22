# Operational costing method (worked example)
Material = Σ issued qty × unit cost on the issue movement (moving average of receipts, falling back to standard). Labour = actual minutes ÷ 60 × work-centre rate. Overhead = labour × work-centre overhead %. Scrap cost = scrap ÷ (good + scrap) × job total, shown separately and *not* spread over good units. Variance = actual − (standard unit cost × good output); positive = adverse.
Example (see `tests/domain.test.ts`): 20 units material @ ₹50 = ₹1,000; 120 min @ ₹300/h = ₹600 labour; 50% overhead = ₹300; total ₹1,900. 9 good + 1 scrap → scrap cost ₹190; standard ₹200 × 9 = ₹1,800 → variance +₹100 adverse.
Finished goods are valued at standard cost on receipt. Corrections never alter closed periods; they post to the current open period with a reason.

# Standard-cost versions
Costing → Standard costs. A draft version rolls up every active item, components first: material = Σ component need (with yield and scrap) × component standard; labour = (setup ÷ lot size + run) minutes ÷ 60 × work-centre rate; overhead = labour × overhead %. Bought items use the current standard or the moving average, chosen when the draft is created. Any cost can be set by hand and is carried into its parents.
Example (`tests/costversions.test.ts`): housing = 2 castings @ ₹30 = ₹60 material; (30 ÷ 1 + 12) min @ ₹300/h = ₹210 labour; 50 % = ₹105 overhead; standard ₹375.
Activating a version (reason required, blocked in a closed period) updates item standards, records the change in value of made stock, and supersedes the previous version. Jobs keep the standard they were released with, so their variance does not change afterwards. Finished goods from those jobs are received at that same standard.
