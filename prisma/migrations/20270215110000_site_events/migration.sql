-- Website-builder: what visitors used and saw on a published site, cookieless totals per page, day and thing.
CREATE TABLE "SiteDailyEvent" (
    "siteId" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "path" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "SiteDailyEvent_pkey" PRIMARY KEY ("siteId","day","path","kind","key")
);
ALTER TABLE "SiteDailyEvent" ADD CONSTRAINT "SiteDailyEvent_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE CASCADE ON UPDATE CASCADE;
