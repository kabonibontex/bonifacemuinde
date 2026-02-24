package com.portlink.backend.model;

import lombok.Data;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.mapping.Document;
import java.time.LocalDateTime;

@Data
@Document(collection = "unlock_codes")
public class UnlockCode {
    @Id
    private String id;
    
    private String codeId;
    private String shipmentId;
    private String adminName;
    private String customerName;
    private String code;
    private String generatedBy;
    private LocalDateTime generatedAt;
    private LocalDateTime expiresAt;
    private LocalDateTime validUntil;
    private LocalDateTime usedAt;
    private String usedBy;
    private boolean isValid;
}
