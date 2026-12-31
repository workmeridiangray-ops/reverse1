-- Degree award references are quoted on certificates: the database refuses a duplicate within an institution.
create unique index graduations_award_reference on graduations(tenant_id, award_reference) where award_reference is not null;
