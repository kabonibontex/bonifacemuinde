package com.portlink.backend.model;

import lombok.Data;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.LocalDateTime;

@Data
@Document(collection = "contact_messages")
public class ContactMessage {
    @Id
    private String id;

    private String messageId;
    private String externalMessageId;
    private String source;
    private String name;
    private String email;
    private String subject;
    private String message;
    private boolean replied;
    private String replySubject;
    private String replyMessage;
    private String repliedBy;
    private LocalDateTime repliedAt;
    private LocalDateTime createdAt;
}
