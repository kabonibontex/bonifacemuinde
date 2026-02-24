package com.portlink.backend.dto;

import lombok.AllArgsConstructor;
import lombok.Data;

import java.time.LocalDateTime;

@Data
@AllArgsConstructor
public class DriverPaymentHistoryResponse {
    private String driverId;
    private String shipmentId;
    private double amountPaid;
    private LocalDateTime date;
    private String paidBy;
}
