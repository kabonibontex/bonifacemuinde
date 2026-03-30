package com.portlink.backend.model;

import com.fasterxml.jackson.annotation.JsonIgnore;
import lombok.Data;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.index.Indexed;
import org.springframework.data.mongodb.core.mapping.Document;
import java.time.LocalDateTime;
import java.util.List;

@Data
@Document(collection = "drivers")
public class Driver {
    @Id
    private String id;
    
    private String driverId;
    @Indexed(unique = true)
    private String username;
    @JsonIgnore
    private String password;
    private String name;
    private String phoneNumber;
    private String licenseNumber;
    @Indexed(unique = true, sparse = true)
    private String email;
    private String avatarBase64;
    private String assignedTruckId;
    private DriverStatus status;
    private Boolean active;
    private double totalEarned;
    private double monthlyPay;
    private double allowance;
    private double currentPeriodTotalPay;
    private int currentPeriodAssignedDays;
    private int paymentMonth;
    private int paymentYear;
    private LocalDateTime earningsUpdatedAt;
    private LocalDateTime createdAt;
    private List<Payment> paymentHistory;
    private String resetToken;
    private LocalDateTime resetTokenExpiry;
}
