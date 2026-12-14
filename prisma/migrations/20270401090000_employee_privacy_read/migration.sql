-- When the employee last opened the privacy notice themselves.
ALTER TABLE "Employee" ADD COLUMN "privacyReadAt" TIMESTAMP(3);
