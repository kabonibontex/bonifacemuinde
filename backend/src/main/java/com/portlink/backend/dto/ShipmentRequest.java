package com.portlink.backend.dto;

import lombok.Data;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import java.time.LocalDateTime;

@Data
public class ShipmentRequest {
    @NotBlank(message = "Container number is required")
    private String containerNumber;
    
    @NotBlank(message = "Shipper name is required")
    private String shipper;
    
    @NotBlank(message = "Origin port is required")
    private String originPort;
    
    @NotBlank(message = "Destination port is required")
    private String destinationPort;
    
    @NotNull(message = "Distance is required")
    @Positive(message = "Distance must be positive")
    private Double distance;
    
    private LocalDateTime estimatedArrival;
    
    private String specialInstructions;
}
