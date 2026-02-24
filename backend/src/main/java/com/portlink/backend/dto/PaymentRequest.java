package com.portlink.backend.dto;

import lombok.Data;

@Data
public class PaymentRequest {
    private String shipmentId;
    private String phoneNumber; // M-Pesa phone number
    private Double amount;
}
