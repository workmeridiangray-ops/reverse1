insert into number_sequences(tenant_id,key,prefix) select id,'enquiry','ENQ' from tenants on conflict do nothing;
insert into number_sequences(tenant_id,key,prefix) select id,'rfq','RFQ' from tenants on conflict do nothing;
insert into number_sequences(tenant_id,key,prefix) select id,'pick_list','PICK' from tenants on conflict do nothing;
alter table enquiries add column stage text;
