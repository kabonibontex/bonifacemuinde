package com.portlink.backend.model;

import com.portlink.backend.util.TimeUtil;
import lombok.Data;
import com.portlink.backend.util.TimeUtil;
import org.springframework.data.annotation.Id;
import com.portlink.backend.util.TimeUtil;
import org.springframework.data.mongodb.core.index.Indexed;
import com.portlink.backend.util.TimeUtil;
import org.springframework.data.mongodb.core.mapping.Document;

import com.portlink.backend.util.TimeUtil;
import java.time.LocalDateTime;
import com.portlink.backend.util.TimeUtil;
import java.util.UUID;

@Data
@Document(collection = "failed_email_notifications")
public class FailedEmailNotification {
    @Id
    private String id;

    @Indexed(unique = true)
    private String notificationId;

    @Indexed
    private String dedupeKey;

    private String channel;
    private String toEmail;
    private String subject;
    private String body;
    private String replyToEmail;
    private String shipmentId;
    private String driverId;
    private String customerId;
    private EmailNotificationStatus status;
    private String lastError;
    private int retryCount;
    private LocalDateTime createdAt;
    private LocalDateTime lastTriedAt;
    private LocalDateTime sentAt;
    private LocalDateTime updatedAt;

    public static FailedEmailNotification create(String channel,
                                                 String toEmail,
                                                 String subject,
                                                 String body,
                                                 String replyToEmail,
                                                 String shipmentId,
                                                 String driverId,
                                                 String customerId,
                                                 String lastError,
                                                 String dedupeKey) {
        FailedEmailNotification item = new FailedEmailNotification();
        item.setNotificationId("EML-" + UUID.randomUUID().toString().substring(0, 8).toUpperCase());
        item.setDedupeKey(dedupeKey);
        item.setChannel(channel);
        item.setToEmail(toEmail);
        item.setSubject(subject);
        item.setBody(body);
        item.setReplyToEmail(replyToEmail);
        item.setShipmentId(shipmentId);
        item.setDriverId(driverId);
        item.setCustomerId(customerId);
        item.setStatus(EmailNotificationStatus.PENDING);
        item.setLastError(lastError);
        item.setRetryCount(0);
        item.setCreatedAt(TimeUtil.now());
        item.setUpdatedAt(TimeUtil.now());
        return item;
    }
}


