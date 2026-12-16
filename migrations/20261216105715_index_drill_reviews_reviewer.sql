-- Covers the drill_reviews.reviewed_by foreign key (db lint: unindexed_foreign_keys).
create index drill_reviews_reviewed_by_idx on public.drill_reviews (reviewed_by);
