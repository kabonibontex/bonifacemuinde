// Converts stored timestamps from UTC to Nairobi time (EAT, UTC+03:00)
// IMPORTANT: Run this once after taking a backup.
// Usage:
//   mongosh "<your_mongodb_uri>/portlink" backend/scripts/mongo/convert-utc-to-eat.js

const HOURS_OFFSET = 3;

function shiftDateExpr(fieldExpr) {
  return {
    $let: {
      vars: {
        raw: fieldExpr,
        parsed: {
          $cond: [
            { $eq: [{ $type: fieldExpr }, "string"] },
            { $dateFromString: { dateString: fieldExpr, onError: null, onNull: null } },
            null,
          ],
        },
      },
      in: {
        $switch: {
          branches: [
            {
              case: { $eq: [{ $type: "$$raw" }, "date"] },
              then: { $dateAdd: { startDate: "$$raw", unit: "hour", amount: HOURS_OFFSET } },
            },
            {
              case: {
                $and: [
                  { $eq: [{ $type: "$$raw" }, "string"] },
                  { $ne: ["$$parsed", null] },
                ],
              },
              then: { $dateAdd: { startDate: "$$parsed", unit: "hour", amount: HOURS_OFFSET } },
            },
          ],
          default: "$$raw",
        },
      },
    },
  };
}

function updateCollection(name, setSpec) {
  const result = db.getCollection(name).updateMany({}, [{ $set: setSpec }]);
  print(`${name}: matched ${result.matchedCount}, modified ${result.modifiedCount}`);
}

// payments
updateCollection("payments", {
  paymentDate: shiftDateExpr("$paymentDate"),
});

// contact_messages
updateCollection("contact_messages", {
  repliedAt: shiftDateExpr("$repliedAt"),
  createdAt: shiftDateExpr("$createdAt"),
});

// admins
updateCollection("admins", {
  createdAt: shiftDateExpr("$createdAt"),
  updatedAt: shiftDateExpr("$updatedAt"),
  resetTokenExpiry: shiftDateExpr("$resetTokenExpiry"),
});

// drivers (includes embedded paymentHistory)
updateCollection("drivers", {
  earningsUpdatedAt: shiftDateExpr("$earningsUpdatedAt"),
  createdAt: shiftDateExpr("$createdAt"),
  resetTokenExpiry: shiftDateExpr("$resetTokenExpiry"),
  paymentHistory: {
    $cond: [
      { $eq: [{ $type: "$paymentHistory" }, "array"] },
      {
        $map: {
          input: "$paymentHistory",
          as: "p",
          in: {
            $mergeObjects: [
              "$$p",
              { paymentDate: shiftDateExpr("$$p.paymentDate") },
            ],
          },
        },
      },
      "$paymentHistory",
    ],
  },
});

// locations
updateCollection("locations", {
  timestamp: shiftDateExpr("$timestamp"),
});

// failed_email_notifications
updateCollection("failed_email_notifications", {
  createdAt: shiftDateExpr("$createdAt"),
  lastTriedAt: shiftDateExpr("$lastTriedAt"),
  sentAt: shiftDateExpr("$sentAt"),
  updatedAt: shiftDateExpr("$updatedAt"),
});

// shipments (includes embedded currentLocation.timestamp)
updateCollection("shipments", {
  assignedAt: shiftDateExpr("$assignedAt"),
  estimatedArrival: shiftDateExpr("$estimatedArrival"),
  actualArrival: shiftDateExpr("$actualArrival"),
  createdAt: shiftDateExpr("$createdAt"),
  updatedAt: shiftDateExpr("$updatedAt"),
  unlockCodeGeneratedAt: shiftDateExpr("$unlockCodeGeneratedAt"),
  currentLocation: {
    $cond: [
      {
        $and: [
          { $ne: ["$currentLocation", null] },
          { $ne: [{ $type: "$currentLocation" }, "missing"] },
        ],
      },
      {
        $mergeObjects: [
          "$currentLocation",
          { timestamp: shiftDateExpr("$currentLocation.timestamp") },
        ],
      },
      "$currentLocation",
    ],
  },
});

// users
updateCollection("users", {
  createdAt: shiftDateExpr("$createdAt"),
  updatedAt: shiftDateExpr("$updatedAt"),
  resetTokenExpiry: shiftDateExpr("$resetTokenExpiry"),
});

// unlock_codes
updateCollection("unlock_codes", {
  generatedAt: shiftDateExpr("$generatedAt"),
  expiresAt: shiftDateExpr("$expiresAt"),
  validUntil: shiftDateExpr("$validUntil"),
  usedAt: shiftDateExpr("$usedAt"),
});
