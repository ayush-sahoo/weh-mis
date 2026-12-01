-- The metric catalogue. Adding a metric later is one INSERT here, not a
-- migration: the extraction JSON schema is generated from these rows at runtime.
-- Units: currency = absolute reporting currency; percent = 32 means 32%.
-- business_models = '{}' means the metric applies to every company.

insert into metric_definitions
  (key, label, category, unit, business_models, is_core, higher_is_better, display_order, description)
values
('revenue_net','Net revenue','pnl','currency','{}',true,true,10,'Revenue net of discounts, returns and taxes. The denominator for every margin below.'),
('revenue_gross','Gross revenue','pnl','currency','{}',false,true,20,'Topline before discounts and returns.'),
('discounts','Discounts & returns','pnl','currency','{}',false,false,30,'Total discounts, coupons and value of returns.'),
('cogs','COGS','pnl','currency','{}',true,false,40,'Direct cost of goods or services sold. Excludes fulfilment and marketing.'),
('fulfilment_cost','Fulfilment & shipping','pnl','currency','{}',true,false,50,'Shipping, last-mile delivery, warehousing and logistics.'),
('packaging_cost','Packaging','pnl','currency','{}',false,false,60,'Primary and secondary packaging materials.'),
('payment_gateway_cost','Payment gateway','pnl','currency','{}',false,false,70,'Payment processing and gateway charges.'),
('marketing_spend','Marketing spend','pnl','currency','{}',true,false,80,'All performance and brand marketing, including agency fees.'),
('salaries','Salaries & wages','pnl','currency','{}',true,false,90,'Total payroll including founders and contractors.'),
('other_opex','Other opex','pnl','currency','{}',true,false,100,'Rent, software, professional fees and everything else operating.'),
('ebitda','EBITDA (reported)','pnl','currency','{}',false,true,110,'As reported by the company, if stated. Not used in derived margins.'),
('cash_balance','Closing cash','cash','currency','{}',true,true,120,'Cash and equivalents at month end. Drives the runway calculation.'),
('net_burn_reported','Net burn (reported)','cash','currency','{}',false,false,130,'Burn as the company reports it. Burn is also derived independently from the P&L.'),
('debt_outstanding','Debt outstanding','cash','currency','{}',false,false,140,'Total borrowings at month end.'),
('headcount','Headcount','team','count','{}',true,true,150,'Full-time employees at month end.'),
('orders','Orders / transactions','growth','count','{}',true,true,160,'Count of orders or transactions completed in the month.'),
('new_customers','New customers','model','count','{d2c}',false,true,200,'First-time purchasers in the month.'),
('returning_customers','Returning customers','model','count','{d2c}',false,true,210,'Customers who had purchased before.'),
('repeat_rate','Repeat rate','model','percent','{d2c}',false,true,220,'Share of orders from returning customers, in percent.'),
('cac','CAC','model','currency','{d2c}',false,false,230,'Blended customer acquisition cost: marketing spend / new customers.'),
('return_rate','Return rate','model','percent','{d2c}',false,false,240,'Share of orders returned or RTO, in percent.'),
('mrr','MRR','model','currency','{saas}',false,true,300,'Monthly recurring revenue at month end.'),
('arr','ARR','model','currency','{saas}',false,true,310,'Annual recurring revenue, normally MRR x 12.'),
('net_new_mrr','Net new MRR','model','currency','{saas}',false,true,320,'New plus expansion minus contraction and churn.'),
('logo_churn_rate','Logo churn','model','percent','{saas}',false,false,330,'Customers lost in the month as a percent of opening customers.'),
('nrr','Net revenue retention','model','percent','{saas}',false,true,340,'Revenue retained plus expansion from existing customers, in percent.'),
('paying_customers','Paying customers','model','count','{saas}',false,true,350,'Active paying accounts at month end.'),
('arpa','ARPA','model','currency','{saas}',false,true,360,'Average revenue per account.'),
('gmv','GMV','model','currency','{marketplace}',false,true,400,'Gross merchandise value transacted in the month.'),
('take_rate','Take rate','model','percent','{marketplace}',false,true,410,'Net revenue as a percent of GMV.'),
('active_buyers','Active buyers','model','count','{marketplace}',false,true,420,'Buyers who transacted in the month.'),
('active_sellers','Active sellers','model','count','{marketplace}',false,true,430,'Sellers with at least one transaction in the month.'),
('aum','AUM','model','currency','{lending}',false,true,500,'Assets under management at month end.'),
('disbursements','Disbursements','model','currency','{lending}',false,true,510,'Value of loans disbursed in the month.'),
('nim','Net interest margin','model','percent','{lending}',false,true,520,'Net interest margin in percent.'),
('gnpa_pct','GNPA','model','percent','{lending}',false,false,530,'Gross non-performing assets as a percent of the book.'),
('collection_efficiency','Collection efficiency','model','percent','{lending}',false,true,540,'Collections as a percent of amount due.'),
('active_borrowers','Active borrowers','model','count','{lending}',false,true,550,'Borrowers with an outstanding loan at month end.')
on conflict (key) do nothing;

-- Derived metrics are listed so the UI can label and order them, but they are
-- never stored: they come from mis_derived.
insert into metric_definitions
  (key, label, category, unit, business_models, is_core, is_derived, higher_is_better, display_order, description)
values
('cm1','CM1','unit_economics','currency','{}',true,true,true,600,'Net revenue less COGS, fulfilment, packaging and payment gateway. Contribution after variable delivery cost.'),
('cm2','CM2','unit_economics','currency','{}',true,true,true,610,'CM1 less marketing spend. Contribution after customer acquisition.'),
('cm1_pct','CM1 %','unit_economics','percent','{}',true,true,true,620,'CM1 as a percent of net revenue.'),
('cm2_pct','CM2 %','unit_economics','percent','{}',true,true,true,630,'CM2 as a percent of net revenue.'),
('gross_margin','Gross margin','unit_economics','currency','{}',false,true,true,640,'Net revenue less COGS.'),
('gross_margin_pct','Gross margin %','unit_economics','percent','{}',true,true,true,650,'Gross margin as a percent of net revenue.'),
('net_burn','Net burn','cash','currency','{}',true,true,false,660,'Total cost base less net revenue. Positive means cash going out.'),
('runway_months','Runway','cash','months','{}',true,true,true,670,'Closing cash divided by average net burn over the trailing three months.'),
('aov','AOV','growth','currency','{}',false,true,true,680,'Net revenue divided by orders.'),
('revenue_mom','Revenue MoM','growth','percent','{}',true,true,true,690,'Month-on-month net revenue growth, in percent.'),
('revenue_yoy','Revenue YoY','growth','percent','{}',true,true,true,700,'Year-on-year net revenue growth, in percent.')
on conflict (key) do nothing;
