package com.portlink.backend.dto;

import lombok.Data;

@Data
public class AdminDriverEarningsUpdateRequest {
    private String driverId;
    private double totalEarned;
    private double monthlyPay;
    private double allowance;
    private double totalPay;
    private int assignedDays;
    private int paymentMonth;
    private int paymentYear;
}
