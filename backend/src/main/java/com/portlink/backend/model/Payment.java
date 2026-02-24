package com.portlink.backend.model;

import lombok.Data;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.mapping.Document;
import java.time.LocalDateTime;

@Data
@Document(collection = "payments")
public class Payment {
    @Id
    private String id;
    
    private String paymentId;
    private String shipmentId;
    private String customerId;
    private double amount;
    private String mpesaReceiptNumber;
    private String checkoutRequestId;
    private String phoneNumber;
    private PaymentStatus status;
    private LocalDateTime paymentDate;
    private String transactionDesc;
    private String driverId; // For driver payments
}
