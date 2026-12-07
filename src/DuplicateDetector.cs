using System;
using System.Collections.Generic;

namespace C17App
{
    public static class DuplicateDetector
    {
        public static DuplicateCheckResult CheckForDuplicates(
            List<AppointmentRecord> existingRecords,
            string currentRecordId,
            string callUpNumber,
            string appointeeName,
            string uniqueItemNumber,
            string effectivityDate)
        {
            var result = new DuplicateCheckResult();
            if (existingRecords == null) return result;

            string cleanCallUp = (callUpNumber ?? "").Trim().ToUpperInvariant();
            string cleanName = NormalizeName(appointeeName);
            string cleanItem = (uniqueItemNumber ?? "").Trim().ToUpperInvariant();
            string cleanDate = (effectivityDate ?? "").Trim();

            foreach (var rec in existingRecords)
            {
                // Skip comparing against self when updating
                if (!string.IsNullOrEmpty(currentRecordId) && rec.id == currentRecordId)
                {
                    continue;
                }

                string recCallUp = (rec.call_up_number ?? "").Trim().ToUpperInvariant();
                string recName = NormalizeName(rec.appointee_name);
                string recItem = (rec.unique_item_number ?? "").Trim().ToUpperInvariant();
                string recDate = (rec.effectivity_date ?? "").Trim();

                // 1. Exact Call-Up Number match
                if (!string.IsNullOrEmpty(cleanCallUp) && cleanCallUp == recCallUp)
                {
                    result.matches.Add(new DuplicateMatch
                    {
                        existing_record = rec,
                        matched_by = "Call-Up Number",
                        description = string.Format("Call-Up Number '{0}' is already assigned to {1} ({2}).", rec.call_up_number, rec.appointee_name, rec.position)
                    });
                    continue; // Skip further checks for this record to avoid duplicate match cards
                }

                // 2. Name + Unique Item Number match
                if (!string.IsNullOrEmpty(cleanName) && !string.IsNullOrEmpty(cleanItem) &&
                    cleanName == recName && cleanItem == recItem)
                {
                    result.matches.Add(new DuplicateMatch
                    {
                        existing_record = rec,
                        matched_by = "Appointee Name + Unique Item Number",
                        description = string.Format("Appointee '{0}' already has an appointment under Unique Item Number '{1}'.", rec.appointee_name, rec.unique_item_number)
                    });
                    continue;
                }

                // 3. Name + Effectivity Date match
                if (!string.IsNullOrEmpty(cleanName) && !string.IsNullOrEmpty(cleanDate) &&
                    cleanName == recName && cleanDate == recDate)
                {
                    result.matches.Add(new DuplicateMatch
                    {
                        existing_record = rec,
                        matched_by = "Appointee Name + Effectivity Date",
                        description = string.Format("Appointee '{0}' already has another appointment effective on '{1}' (Call-Up: {2}, Position: {3}).", rec.appointee_name, rec.effectivity_date, rec.call_up_number, rec.position)
                    });
                }
            }

            result.is_duplicate = result.matches.Count > 0;
            return result;
        }

        private static string NormalizeName(string name)
        {
            if (string.IsNullOrEmpty(name)) return "";
            // Remove punctuation and extra spaces, lowercase
            char[] chars = name.ToCharArray();
            var sb = new System.Text.StringBuilder();
            bool lastWasSpace = false;
            foreach (char c in chars)
            {
                if (char.IsLetterOrDigit(c))
                {
                    sb.Append(char.ToLowerInvariant(c));
                    lastWasSpace = false;
                }
                else if (char.IsWhiteSpace(c) && !lastWasSpace)
                {
                    sb.Append(' ');
                    lastWasSpace = true;
                }
            }
            return sb.ToString().Trim();
        }
    }
}
