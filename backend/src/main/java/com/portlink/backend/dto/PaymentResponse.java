package com.portlink.backend.dto;

import com.portlink.backend.model.PaymentStatus;
import lombok.Data;

import java.time.LocalDateTime;

@Data
public class PaymentResponse {
    private String paymentId;
    private String shipmentId;
    private double amount;
    private String phoneNumber;
    private PaymentStatus status;
    private LocalDateTime paymentDate;
    private String message;
}
